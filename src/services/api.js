import axios from "axios";
import Constants from "expo-constants";
import { clearStoredSession, getToken } from "./secureStorage";
import CacheService from './cacheService';
import { clearAdminCache } from './adminCache';
import { clearEstudiosCache } from './EstudiosCache';
import { notifySessionExpired } from './sessionEvents';

let cacheGeneration = 0;
const clearResponseCaches = async () => {
  cacheGeneration++;
  await Promise.all([CacheService.clear(), clearAdminCache(), clearEstudiosCache()]);
};

// Base URL por plataforma
export const API_URL = Constants.expoConfig?.extra?.API_URL;

if (!API_URL) {
  throw new Error("API_URL no está configurada");
}

const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

// 🔐 Interceptor: agregar token
api.interceptors.request.use(
  async (config) => {
    config.cacheGeneration = cacheGeneration;
    const token = await getToken();
    config.sessionIdentity = token || null;
    if (config.pushSessionToken && token !== config.pushSessionToken) {
      throw Object.assign(new Error('session_changed'), { code: 'ERR_SESSION_CHANGED' });
    }
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    } else delete config.headers.Authorization;
    return config;
  },
  (error) => Promise.reject(error),
);

// 🚨 Interceptor: token inválido
api.interceptors.response.use(
  async (response) => {
    if (response.config && 'sessionIdentity' in response.config && response.config.sessionIdentity !== (await getToken() || null)) {
      throw Object.assign(new Error('session_changed'), { code: 'ERR_SESSION_CHANGED' });
    }
    const sent = response.config?.headers?.Authorization;
    if (sent && sent !== `Bearer ${await getToken()}`) {
      throw Object.assign(new Error('session_changed'), { code: 'ERR_SESSION_CHANGED' });
    }
    const method = response.config?.method?.toLowerCase();
    if (['post', 'put', 'patch', 'delete'].includes(method)) await clearResponseCaches();
    if (method === 'get' && response.config.cacheGeneration !== undefined && response.config.cacheGeneration !== cacheGeneration) {
      if (response.config.cacheRetried) throw Object.assign(new Error('cache_invalidated'), { code: 'ERR_CACHE_INVALIDATED' });
      return api.request({ ...response.config, cacheRetried: true });
    }
    return response;
  },
  async (error) => {
    if (error.config && 'sessionIdentity' in error.config && error.config.sessionIdentity !== (await getToken() || null)) {
      return Promise.reject(Object.assign(new Error('session_changed'), { code: 'ERR_SESSION_CHANGED' }));
    }
    const sent = error.config?.headers?.Authorization;
    if (sent && sent !== `Bearer ${await getToken()}`) {
      return Promise.reject(Object.assign(new Error('session_changed'), { code: 'ERR_SESSION_CHANGED' }));
    }
    if (error.response?.status === 401) {
      await clearResponseCaches();
      await clearStoredSession();
      notifySessionExpired();
    }
    return Promise.reject(error);
  },
);

export default api;
