import useMedicalRequests from '../hooks/useMedicalRequests';
import ConnectionStatus from './NursingConnectionStatus';
import { adminErrorMessage } from '../services/adminFeedback';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import api from '../services/api';
import { CacheKeys, invalidateCachePrefix, removeCache } from '../services/EstudiosCache';
import { useLanguage } from '../context/LanguageContext';

export default function UploadResultForm(props) {
  return <StudyForm key={`${props.route?.params?.id_examen}:${props.route?.params?.tipo}`} {...props} />;
}
function StudyForm({ navigation, route }) {
  const { t } = useLanguage();
  const { id_examen, tipo = 'LABORATORIO' } = route.params || {};
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [solicitud, setSolicitud] = useState(null);
  const [observaciones, setObservaciones] = useState('');
  const [archivos, setArchivos] = useState([]);
  const [error, setError] = useState('');

  // ============================================================
  //  LOAD REQUEST WITH CACHE
  // ============================================================
  const requests = useMedicalRequests(`studies:${id_examen}:${tipo}`);
  const reload = async () => {
    if (!/^[1-9]\d{0,14}$/.test(String(id_examen)) || !['LABORATORIO', 'GABINETE'].includes(tipo)) {
      setError(t('studies.missingExamId')); setLoading(false); return;
    }
    await requests.load(`/exams/${id_examen}/info`, data => { setLoading(false); setSolicitud(data); }, value => value && typeof value.paciente === 'string');
    if (requests.current()) setLoading(false);
  };
  useEffect(() => { reload(); }, [id_examen, tipo]);

  // ============================================================
  //  FILE SELECTION
  // ============================================================
  const pickDocuments = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/png', 'image/jpeg'],
        multiple: true,
        copyToCacheDirectory: true,
      });

      if (result.canceled || result.type === 'cancel') {
        return;
      }

      let selectedFiles = [];

      if (result.assets) {
        selectedFiles = result.assets.map(asset => ({
          uri: asset.uri,
          name: asset.name || 'file',
          type: asset.mimeType || 'application/octet-stream',
          size: asset.size || 0,
        }));
      } else if (result.output) {
        selectedFiles = result.output.map(file => ({
          uri: file.uri,
          name: file.name || 'file',
          type: file.type || file.mimeType || 'application/octet-stream',
          size: file.size || 0,
        }));
      } else if (result.uri) {
        selectedFiles = [{
          uri: result.uri,
          name: result.name || 'file',
          type: result.type || result.mimeType || 'application/octet-stream',
          size: result.size || 0,
        }];
      }

      if (selectedFiles.length === 0) {
        Alert.alert(t('studies.notice'), t('studies.noFileObtained'));
        return;
      }

      setArchivos(prev => {
        const existingUris = new Set(prev.map(f => f.uri));
        const newFiles = selectedFiles.filter(f => !existingUris.has(f.uri));
        return [...prev, ...newFiles];
      });

    } catch (err) {
      Alert.alert(t('studies.error'), t('studies.selectFilesError'));
    }
  };

  const removeFile = (index) => {
    setArchivos(prev => prev.filter((_, i) => i !== index));
  };

  // ============================================================
  //  SUBMIT WITH CACHE INVALIDATION
  // ============================================================
  const handleSubmit = async () => {
    if (requests.sending.current) return;
    if (!/^[1-9]\d{0,14}$/.test(String(id_examen)) || !['LABORATORIO', 'GABINETE'].includes(tipo)) return;
    if (!requests.current() || requests.connection.status === 'error') return;
    if (archivos.length === 0) {
      Alert.alert(t('studies.error'), t('studies.selectAtLeastOneFile'));
      return;
    }

    const MAX_SIZE = 25 * 1024 * 1024;
    for (const file of archivos) {
      if (file.size > MAX_SIZE) {
        Alert.alert(t('studies.error'), t('studies.fileTooLarge', { file: file.name }));
        return;
      }
    }

    const message = archivos.length > 10 ? 'Selecciona como máximo 10 archivos.'
      : observaciones.length > 2000 ? 'Las observaciones deben tener como máximo 2000 caracteres.'
      : archivos.some(file => !/\.(pdf|png|jpe?g)$/i.test(file.name) || !file.size || file.size > 25 * 1024 * 1024)
        ? 'Selecciona archivos PDF, PNG o JPEG con datos y de hasta 25 MB.' : '';
    if (message) { Alert.alert(t('studies.error'), message); return; }
    requests.sending.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();

      archivos.forEach((file) => {
        formData.append('archivos', {
          uri: file.uri,
          name: file.name,
          type: file.type,
        });
      });

      formData.append('observaciones', observaciones);
      formData.append('type', tipo);

      await api.post(`/exams/${id_examen}/results/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Accept': 'application/json',
        },
        timeout: 60000,
      });

      // Invalidate cache for lists, counts, and exam detail
      await invalidateCachePrefix('estudios_all_');
      await removeCache(CacheKeys.counts);
      await removeCache(CacheKeys.examenInfo(id_examen));

      if (!requests.current()) return;
      Alert.alert(t('studies.success'), t('studies.uploadSuccess'), [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (err) {
      let msg = t('studies.uploadError');
      msg = adminErrorMessage(err, msg);
      Alert.alert(t('studies.error'), msg);
    } finally {
      requests.sending.current = false;
      if (requests.current()) setSubmitting(false);
    }
  };

  // ============================================================
  //  RENDER
  // ============================================================
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#667eea" />
        <Text style={styles.loadingText}>{t('studies.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => navigation.goBack()}>
          <Text style={styles.retryText}>{t('studies.goBack')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (requests.connection.denied) return <ConnectionStatus {...requests.connection} />;

  return (
    <ScrollView style={styles.container}>
      <LinearGradient colors={['#667eea', '#764ba2']} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          <Ionicons name="cloud-upload-outline" size={20} color="#fff" /> {t('studies.uploadResults')}
        </Text>
        <TouchableOpacity onPress={reload} accessibilityLabel="Recargar" style={styles.backButton}><Ionicons name="refresh" size={24} color="#fff" /></TouchableOpacity>
      </LinearGradient>
      <ConnectionStatus {...requests.connection} />

      {/* Patient Info Card */}
      <View style={styles.patientCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {solicitud?.paciente ? solicitud.paciente.charAt(0) : 'P'}
          </Text>
        </View>
        <View style={styles.patientInfo}>
          <Text style={styles.patientName}>{solicitud?.paciente || '-'}</Text>
          <View style={styles.patientDetails}>
            <Ionicons name="bed-outline" size={14} color="#718096" />
            <Text style={styles.detailText}>{t('studies.room')}: {solicitud?.habitacion || '-'}</Text>
          </View>
          <View style={styles.patientDetails}>
            <Ionicons name="flask-outline" size={14} color="#718096" />
            <Text style={styles.detailText}>{t('studies.module')}: {solicitud?.estudios || '-'}</Text>
          </View>
        </View>
      </View>

      {/* File Selection Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('studies.selectFiles')}</Text>
        <TouchableOpacity style={styles.pickButton} onPress={pickDocuments}>
          <Ionicons name="attach-outline" size={20} color="#4dabf7" />
          <Text style={styles.pickButtonText}>{t('studies.chooseFiles')}</Text>
        </TouchableOpacity>

        {archivos.length > 0 && (
          <View style={styles.fileList}>
            {archivos.map((file, index) => (
              <View key={`${file.uri}_${index}`} style={styles.fileItem}>
                <Ionicons name="document-text-outline" size={18} color="#4a5568" />
                <Text style={styles.fileName} numberOfLines={1}>{file.name}</Text>
                <Text style={styles.fileSize}>
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </Text>
                <TouchableOpacity onPress={() => removeFile(index)}>
                  <Ionicons name="close-circle" size={22} color="#e53e3e" />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.hint}>{t('studies.formatsHint')}</Text>
      </View>

      {/* Observations Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('studies.observations')}</Text>
        <TextInput
          style={styles.textArea}
          multiline
          numberOfLines={4}
          placeholder={t('studies.observationsPlaceholder')}
          placeholderTextColor="#a0aec0"
          value={observaciones}
          onChangeText={setObservaciones}
        />
      </View>

      <TouchableOpacity
        style={[styles.submitButton, submitting && styles.disabledButton]}
        onPress={handleSubmit}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="cloud-upload-outline" size={20} color="#fff" />
            <Text style={styles.submitText}>{t('studies.uploadResults')}</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f7fafc',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#f7fafc',
  },
  loadingText: {
    marginTop: 12,
    color: '#718096',
  },
  errorText: {
    color: '#e53e3e',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#667eea',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#fff',
    fontWeight: '500',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 60,
    paddingBottom: 16,
    paddingHorizontal: 20,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  patientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#667eea',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  patientInfo: {
    flex: 1,
  },
  patientName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2d3748',
    marginBottom: 4,
  },
  patientDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  detailText: {
    fontSize: 13,
    color: '#718096',
    marginLeft: 6,
  },
  card: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2d3748',
    marginBottom: 12,
  },
  pickButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e8f4fd',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#4dabf7',
    borderStyle: 'dashed',
  },
  pickButtonText: {
    color: '#4dabf7',
    fontWeight: '500',
    fontSize: 15,
    marginLeft: 8,
  },
  fileList: {
    marginTop: 12,
  },
  fileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f7fafc',
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
  },
  fileName: {
    flex: 1,
    color: '#2d3748',
    fontSize: 14,
    marginLeft: 8,
  },
  fileSize: {
    fontSize: 12,
    color: '#718096',
    marginHorizontal: 8,
  },
  hint: {
    fontSize: 12,
    color: '#a0aec0',
    marginTop: 8,
  },
  textArea: {
    height: 100,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 12,
    textAlignVertical: 'top',
    fontSize: 14,
    color: '#2d3748',
    backgroundColor: '#f7fafc',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#667eea',
    marginHorizontal: 16,
    marginTop: 20,
    marginBottom: 30,
    paddingVertical: 14,
    borderRadius: 12,
    shadowColor: '#667eea',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  disabledButton: {
    opacity: 0.6,
  },
});
