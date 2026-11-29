import useMedicalRequests from '../hooks/useMedicalRequests';
import ConnectionStatus from './NursingConnectionStatus';
import { adminErrorMessage } from '../services/adminFeedback';
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Switch,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import api from '../services/api';
import { CacheKeys, invalidateCachePrefix, removeCache } from '../services/EstudiosCache';
import { useLanguage } from '../context/LanguageContext';

export default function EditResultForm(props) {
  return <StudyForm key={`${props.route?.params?.id_examen}:${props.route?.params?.tipo}`} {...props} />;
}
function StudyForm({ navigation, route }) {
  const { t } = useLanguage();
  const { id_examen, tipo = 'LABORATORIO' } = route.params || {};
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [info, setInfo] = useState({ paciente: '', habitacion: '', archivos: [], observaciones: '' });
  const [nuevosArchivos, setNuevosArchivos] = useState([]);
  const [archivosAEliminar, setArchivosAEliminar] = useState({});
  const [error, setError] = useState('');

  // ============================================================
  //  LOAD INFO WITH CACHE
  // ============================================================
  const requests = useMedicalRequests(`studies:${id_examen}:${tipo}`);
  const initialized = useRef(false);
  const dirty = useRef(false);
  const reload = async () => {
    if (!/^[1-9]\d{0,14}$/.test(String(id_examen)) || !['LABORATORIO', 'GABINETE'].includes(tipo)) {
      setError(t('studies.missingExamId')); setLoading(false); return;
    }
    await requests.load(`/exams/${id_examen}/edit-info?type=${tipo}`, data => { setLoading(false); if (!initialized.current) { setInfo({ paciente: data.paciente || '', habitacion: data.habitacion || '', archivos: data.archivos || [], observaciones: data.observaciones || '' }); setArchivosAEliminar({}); initialized.current = true; } else { setInfo(previous => ({ ...previous, observaciones: dirty.current ? previous.observaciones : data.observaciones || '', paciente: data.paciente || '', habitacion: data.habitacion || '', archivos: data.archivos || [] })); } }, value => value && typeof value.paciente === 'string' && Array.isArray(value.archivos));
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

      if (result.canceled || result.type === 'cancel') return;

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

      if (selectedFiles.length === 0) return;

      setNuevosArchivos(prev => {
        const existing = new Set(prev.map(f => f.uri));
        const newFiles = selectedFiles.filter(f => !existing.has(f.uri));
        return [...prev, ...newFiles];
      });
    } catch (err) {
      Alert.alert(t('studies.error'), t('studies.selectFilesError'));
    }
  };

  const removeNuevoArchivo = (index) => {
    setNuevosArchivos(prev => prev.filter((_, i) => i !== index));
  };

  const toggleEliminar = (nombre) => {
    setArchivosAEliminar(prev => ({
      ...prev,
      [nombre]: !prev[nombre]
    }));
  };

  // ============================================================
  //  SUBMIT WITH CACHE INVALIDATION
  // ============================================================
  const handleSubmit = async () => {
    if (requests.sending.current) return;
    if (!/^[1-9]\d{0,14}$/.test(String(id_examen)) || !['LABORATORIO', 'GABINETE'].includes(tipo)) return;
    if (!requests.current() || requests.connection.status === 'error') return;
    const archivosExistentes = info.archivos.filter(nombre => !archivosAEliminar[nombre]);
    if (archivosExistentes.length === 0 && nuevosArchivos.length === 0) {
      Alert.alert(t('studies.error'), t('studies.keepOneFile'));
      return;
    }

    const MAX_SIZE = 25 * 1024 * 1024;
    for (const file of nuevosArchivos) {
      if (file.size > MAX_SIZE) {
        Alert.alert(t('studies.error'), t('studies.fileTooLarge', { file: file.name }));
        return;
      }
    }

    const message = nuevosArchivos.length > 10 ? 'Selecciona como máximo 10 archivos.'
      : info.observaciones.length > 2000 ? 'Las observaciones deben tener como máximo 2000 caracteres.'
      : nuevosArchivos.some(file => !/\.(pdf|png|jpe?g)$/i.test(file.name) || !file.size || file.size > 25 * 1024 * 1024)
        ? 'Selecciona archivos PDF, PNG o JPEG con datos y de hasta 25 MB.' : '';
    if (message) { Alert.alert(t('studies.error'), message); return; }
    requests.sending.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();

      nuevosArchivos.forEach((file) => {
        formData.append('archivos', {
          uri: file.uri,
          name: file.name,
          type: file.type,
        });
      });

      const eliminarList = Object.keys(archivosAEliminar).filter(nombre => archivosAEliminar[nombre]);
      eliminarList.forEach(nombre => {
        formData.append('eliminar_archivos', nombre);
      });

      formData.append('observaciones', info.observaciones);
      formData.append('type', tipo);

      await api.put(`/exams/${id_examen}/edit`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Accept': 'application/json',
        },
        timeout: 60000,
      });

      // Invalidate cache for lists, counts, info and edit-info
      await invalidateCachePrefix('estudios_all_');
      await removeCache(CacheKeys.counts);
      await removeCache(CacheKeys.examenInfo(id_examen));
      await removeCache(CacheKeys.examenEditInfo(id_examen, tipo));

      if (!requests.current()) return;
      Alert.alert(t('studies.success'), t('studies.changesSaved'), [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (err) {
      let msg = t('studies.updateError');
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
        <Text style={styles.loadingText}>{t('studies.loadingData')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle-outline" size={48} color="#e53e3e" />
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
          <Ionicons name="create-outline" size={20} color="#fff" /> {t('studies.editResults')}
        </Text>
        <TouchableOpacity onPress={reload} accessibilityLabel="Recargar" style={styles.backButton}>
          <Ionicons name="refresh" size={24} color="#fff" />
        </TouchableOpacity>
      </LinearGradient>
      <ConnectionStatus {...requests.connection} />

      {/* Patient Summary Card */}
      <View style={styles.summaryCard}>
        <View>
          <Text style={styles.summaryTitle}>{info.paciente}</Text>
          <Text style={styles.summarySubtitle}>
            <Ionicons name="bed-outline" size={14} color="#718096" /> {t('studies.room')}: {info.habitacion}
          </Text>
        </View>
        <View style={styles.statsPill}>
          <Ionicons name="document-text-outline" size={16} color="#667eea" />
          <Text style={styles.statsPillText}>{info.archivos.length}</Text>
        </View>
      </View>

      {/* Existing Files Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('studies.existingFiles')}</Text>
        {info.archivos.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="document-outline" size={32} color="#cbd5e0" />
            <Text style={styles.emptyText}>{t('studies.noFilesRegistered')}</Text>
          </View>
        ) : (
          info.archivos.map((nombre, index) => (
            <View key={index} style={styles.fileItem}>
              <View style={styles.fileItemLeft}>
                <Ionicons name="document-text-outline" size={18} color="#4a5568" />
                <Text style={styles.fileName} numberOfLines={1}>{nombre}</Text>
              </View>
              <View style={styles.switchContainer}>
                <Text style={styles.switchLabel}>{t('studies.delete')}</Text>
                <Switch
                  value={archivosAEliminar[nombre] || false}
                  onValueChange={() => toggleEliminar(nombre)}
                  trackColor={{ false: '#cbd5e0', true: '#e53e3e' }}
                  thumbColor={archivosAEliminar[nombre] ? '#e53e3e' : '#f4f4f4'}
                />
              </View>
            </View>
          ))
        )}
      </View>

      {/* Add New Files Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('studies.addNewFiles')}</Text>
        <TouchableOpacity style={styles.pickButton} onPress={pickDocuments}>
          <Ionicons name="attach-outline" size={20} color="#4dabf7" />
          <Text style={styles.pickButtonText}>{t('studies.selectFiles')}</Text>
        </TouchableOpacity>

        {nuevosArchivos.length > 0 && (
          <View style={styles.fileList}>
            {nuevosArchivos.map((file, index) => (
              <View key={`${file.uri}_${index}`} style={styles.fileItem}>
                <View style={styles.fileItemLeft}>
                  <Ionicons name="document-text-outline" size={18} color="#4a5568" />
                  <Text style={styles.fileName} numberOfLines={1}>{file.name}</Text>
                </View>
                <Text style={styles.fileSize}>
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </Text>
                <TouchableOpacity onPress={() => removeNuevoArchivo(index)}>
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
          value={info.observaciones}
          onChangeText={(text) => { dirty.current = true; setInfo({ ...info, observaciones: text }); }}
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
            <Ionicons name="save-outline" size={20} color="#fff" />
            <Text style={styles.submitText}>{t('studies.saveChanges')}</Text>
          </>
        )}
      </TouchableOpacity>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          <Ionicons name="shield-checkmark-outline" size={12} color="rgba(0,0,0,0.4)" />
          {' '}{t('studies.hospitalFooter')}
        </Text>
      </View>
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
    fontSize: 14,
  },
  errorText: {
    color: '#e53e3e',
    fontSize: 16,
    textAlign: 'center',
    marginVertical: 12,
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
    fontSize: 14,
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
  closeButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  summaryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
  summaryTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2d3748',
  },
  summarySubtitle: {
    fontSize: 13,
    color: '#718096',
    marginTop: 4,
  },
  statsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#667eea20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statsPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#667eea',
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
  emptyState: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  emptyText: {
    color: '#a0aec0',
    fontSize: 14,
    marginTop: 4,
  },
  fileItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f7fafc',
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
  },
  fileItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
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
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  switchLabel: {
    fontSize: 12,
    color: '#718096',
    marginRight: 6,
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
  footer: {
    marginTop: 10,
    marginBottom: 20,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
  },
});
