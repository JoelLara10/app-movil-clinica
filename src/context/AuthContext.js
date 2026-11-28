import { onSessionExpired } from '../services/sessionEvents';
import { unregisterMonitoringPush } from '../services/monitoringNotifications';
import { clearMonitoringCache } from '../services/monitoringCache';
import React, { createContext, useState, useContext, useEffect } from 'react';
import api from '../services/api';
import {
  clearStoredSession,
  getStoredUser,
  getToken,
  setStoredUser,
  setToken,
} from '../services/secureStorage';
import CacheService from '../services/cacheService';
import { clearAdminCache } from '../services/adminCache';
import { clearEstudiosCache } from '../services/EstudiosCache';

const AuthContext = createContext({});
export const useAuth = () => useContext(AuthContext);

const isValidUser = (user) => (
  user
  && typeof user === 'object'
  && typeof user.id === 'string'
  && typeof user.username === 'string'
  && typeof user.role === 'string'
);

const isValidAuthResponse = (data) => (
  data
  && typeof data.token === 'string'
  && data.token.length > 0
  && data.token.length <= 4096
  && isValidUser(data.user)
);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => onSessionExpired(() => { setUser(null); delete api.defaults.headers.Authorization; }), []);

  useEffect(() => {
    loadStoredData();
  }, []);

  const loadStoredData = async () => {
    try {
      const storedUser = await getStoredUser();
      const storedToken = await getToken();

      if (!storedUser || !storedToken) {
        return;
      }

      const parsedUser = JSON.parse(storedUser);

      // SEGURIDAD (Joel): los datos locales pueden quedar vencidos o ser
      // alterados. Primero se valida su estructura antes de utilizarlos.
      if (!isValidUser(parsedUser)) {
        throw new Error('Invalid stored session');
      }

      api.defaults.headers.Authorization = `Bearer ${storedToken}`;

      // SEGURIDAD (Joel): la sesión guardada se confirma con /auth/me.
      // Solo después de que la API valide el JWT y el estado de la cuenta
      // se permite que la aplicación muestre módulos autenticados.
      const response = await api.get('/auth/me');

      if (!isValidUser(response.data)) {
        throw new Error('Invalid session response');
      }

      await setStoredUser(response.data);
      setUser(response.data);
    } catch (_error) {
      // SEGURIDAD (Joel): cualquier sesión inválida se elimina por completo
      // y no se muestran tokens ni detalles internos en los registros.
      await clearStoredSession();
      delete api.defaults.headers.Authorization;
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async (username, password) => {
    clearMonitoringCache();
    await Promise.all([CacheService.clear(), clearAdminCache(), clearEstudiosCache()]);
    setError(null);

    try {
      const response = await api.post('/auth/login', { username, password });

      if (!isValidAuthResponse(response.data)) {
        const invalidResponseError = new Error('Invalid authentication response');
        invalidResponseError.code = 'INVALID_AUTH_RESPONSE';
        throw invalidResponseError;
      }

      const { token, user: userData } = response.data;

      await setToken(token);
      await setStoredUser(userData);

      api.defaults.headers.Authorization = `Bearer ${token}`;
      setUser(userData);

      return { success: true };
    } catch (err) {
      const reason = err.response?.status === 401
        ? 'invalid_credentials'
        : (!err.response && err.request ? 'connection' : 'unexpected');

      const message = reason === 'connection'
        ? 'Error de conexión'
        : 'No fue posible iniciar sesión';

      setError(message);
      return { success: false, reason };
    }
  };

  const logout = async () => {
    try {
      try { await unregisterMonitoringPush(); } catch { /* Server logout also removes this session's registrations. */ }
      await api.post('/auth/logout');
    } catch (_error) {
      // La sesión local siempre se cierra aunque la red no esté disponible.
    } finally {
      await clearStoredSession();
      await Promise.all([
        CacheService.clear(),
        clearAdminCache(),
        clearEstudiosCache(),
      ]);
      setUser(null);
      delete api.defaults.headers.Authorization;
    }
  };

  const updateUser = async (userData) => {
    setUser(userData);
    await setStoredUser(userData);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        login,
        logout,
        updateUser,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
