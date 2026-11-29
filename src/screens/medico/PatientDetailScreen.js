import useMedicalRequests from '../../hooks/useMedicalRequests';
import NursingConnectionStatus from '../../components/NursingConnectionStatus';
// src/screens/medico/PatientDetailScreen.js
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import api from "../../services/api";
import moment from "moment";
import "moment/locale/es";
import { usePatient } from "../../context/PatientContext";
import { useLanguage } from "../../context/LanguageContext";


const PatientDetailScreen = ({ navigation, route }) => {
  const { id_atencion, Id_exp } = route.params || {};
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const { setSelectedPatient, selectPatient } = usePatient();
  const { t, lang } = useLanguage();
  const { connection, load, current } = useMedicalRequests(`${id_atencion}_${Id_exp}`);

  useEffect(() => {
    moment.locale(lang === 'es' ? 'es' : 'en-gb');
  }, [lang]);

  useEffect(() => {
    if (id_atencion && Id_exp) {
      // Guardar correctamente en el contexto
      setSelectedPatient({
        id_atencion,
        Id_exp
      });

      // También puedes usar selectPatient si lo tienes
      // selectPatient({ id_atencion, Id_exp });
    }
    loadPatientData();
  }, [id_atencion, Id_exp]);

  const loadPatientData = async () => {
    setLoading(true);
    await load(`/paciente/${id_atencion}/${Id_exp}`, data => { setPatient(data); setLoading(false); }, 'object');
    if (current()) setLoading(false);
  };

  const calculateAge = (fecnac) => {
    if (!fecnac) return "N/A";
    const birthDate = new Date(fecnac);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < birthDate.getDate())
    ) {
      age--;
    }
    return age;
  };

  const modules = [
    {
      title: t('medico.vitalSigns'),
      icon: "heart-outline",
      screen: "VitalSigns",
      color: "#e53e3e",
      bgColor: "#fff5f5",
    },
    {
      title: t('medico.medicalNote'),
      icon: "document-text-outline",
      screen: "MedicalNote",
      color: "#4299e1",
      bgColor: "#ebf8ff",
    },
    {
      title: t('medico.diagnosis'),
      icon: "medkit-outline",
      screen: "Diagnosis",
      color: "#48bb78",
      bgColor: "#f0fff4",
    },
    {
      title: t('medico.prescription'),
      icon: "document-outline",
      screen: "Prescription",
      color: "#ed8936",
      bgColor: "#fffaf0",
    },
    {
      title: t('common.exams'),
      icon: "flask-outline",
      screen: "Exams",
      color: "#9f7aea",
      bgColor: "#faf5ff",
    },
  ];

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#667eea" />
        <Text style={styles.loadingText}>{t('medico.loadingInfo')}</Text>
      </View>
    );
  }

  const pacienteData = patient?.paciente || {};
  const familiarData = patient?.familiar || {};
  const medicosData = patient?.medicos || [];
  const camaData = patient?.cama || { num_cama: t('common.notAssigned'), tipo: "" };

  if (connection.denied) return <NursingConnectionStatus {...connection} />;

  return (
    <ScrollView style={styles.container}>
      {/* Header - igual */}
      <LinearGradient colors={["#667eea", "#764ba2"]} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          <Ionicons name="person-outline" size={20} color="#fff" /> {t('medico.patientDetail')}
        </Text>
        <TouchableOpacity accessibilityLabel="Recargar" onPress={loadPatientData}><Ionicons name="refresh" size={24} color="#fff" /></TouchableOpacity>
      </LinearGradient>
      <NursingConnectionStatus status={connection.status} message={connection.message} />

      {/* Tarjeta principal */}
      <View style={styles.mainCard}>
        {/* Información del paciente */}
        <View style={styles.patientHeader}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={40} color="#fff" />
          </View>
          <View style={styles.patientInfo}>
            <Text style={styles.patientName}>
              {pacienteData.papell || ""} {pacienteData.sapell || ""}{" "}
              {pacienteData.nom_pac || t('medico.patient')}
            </Text>
            <View style={styles.expBadge}>
              <Text style={styles.expBadgeText}>
                {t('common.file')}: {pacienteData.Id_exp || Id_exp}
              </Text>
            </View>
          </View>
        </View>

        {/* Grid de información */}
        <View style={styles.infoGrid}>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>{t('medico.age')}</Text>
            <Text style={styles.infoValue}>
              {calculateAge(pacienteData.fecnac)} {t('common.years')}
            </Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>{t('medico.admissionDate')}</Text>
            <Text style={styles.infoValue}>
              {pacienteData.fecha
                ? moment(pacienteData.fecha).format("DD/MM/YYYY")
                : "N/A"}
            </Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>{t('medico.bed')}</Text>
            <Text style={styles.infoValue}>
              {camaData.num_cama} - {camaData.tipo || "N/A"}
            </Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>{t('medico.diagnosis')}</Text>
            <Text style={styles.infoValue}>
              {pacienteData.motivo_atn || t('medico.pending')}
            </Text>
          </View>
        </View>

        {/* Alergias */}
        {pacienteData.alergias && (
          <View style={styles.alergiasContainer}>
            <Text style={styles.alergiasLabel}>
              <Ionicons name="alert-circle-outline" size={14} color="#e53e3e" />{" "}
              {t('medico.allergies')}:
            </Text>
            <Text style={styles.alergiasText}>{pacienteData.alergias}</Text>
          </View>
        )}

        {/* Médicos */}
        {medicosData.length > 0 && (
          <View style={styles.medicosContainer}>
            <Text style={styles.medicosLabel}>
              <Ionicons name="medkit-outline" size={14} color="#667eea" />{" "}
              {t('medico.treatingDoctors')}:
            </Text>
            {medicosData.map((med, idx) => (
              <Text key={idx} style={styles.medicosText}>
                • {med.doctor}
              </Text>
            ))}
          </View>
        )}

        {/* Familiar responsable */}
        {familiarData && familiarData.nombre && (
          <View style={styles.familiarContainer}>
            <Text style={styles.familiarLabel}>
              <Ionicons name="people-outline" size={14} color="#48bb78" />{" "}
              {t('medico.responsibleFamily')}:
            </Text>
            <Text style={styles.familiarText}>
              {familiarData.nombre} (
              {familiarData.parentesco || t('medico.notSpecified')}) - Tel:{" "}
              {familiarData.telefono || "N/A"}
            </Text>
          </View>
        )}
      </View>

      {/* Acciones médicas */}
      <View style={styles.modulesContainer}>
        <Text style={styles.modulesTitle}>
          <Ionicons name="flash-outline" size={18} color="#667eea" /> {t('medico.medicalModules')}
        </Text>
        <View style={styles.modulesGrid}>
          {modules.map((mod, index) => (
            <TouchableOpacity
              disabled={!patient?.paciente || connection.status === 'error'}
              key={index}
              style={[styles.moduleCard, { backgroundColor: mod.bgColor }]}
              onPress={() =>
                navigation.navigate(mod.screen, {
                  id_atencion,
                  Id_exp,   // ← Aseguramos que se pase también aquí
                })
              }
            >
              <View style={[styles.moduleIcon, { backgroundColor: mod.color + "20" }]}>
                <Ionicons name={mod.icon} size={24} color={mod.color} />
              </View>
              <Text style={[styles.moduleTitle, { color: mod.color }]}>
                {mod.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f7fafc",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f7fafc",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: "#718096",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#fff",
  },
  mainCard: {
    backgroundColor: "#fff",
    marginHorizontal: 16,
    marginTop: 16,
    padding: 20,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  patientHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  avatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: "#667eea",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  patientInfo: {
    flex: 1,
  },
  patientName: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#2d3748",
    marginBottom: 6,
  },
  expBadge: {
    backgroundColor: "#667eea20",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: "flex-start",
  },
  expBadgeText: {
    fontSize: 12,
    color: "#667eea",
    fontWeight: "600",
  },
  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 16,
  },
  infoItem: {
    width: "50%",
    paddingVertical: 12,
    paddingRight: 10,
  },
  infoLabel: {
    fontSize: 11,
    color: "#a0aec0",
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2d3748",
  },
  alergiasContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    backgroundColor: "#fff5f5",
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  alergiasLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#e53e3e",
    marginRight: 8,
  },
  alergiasText: {
    fontSize: 12,
    color: "#4a5568",
    flex: 1,
  },
  medicosContainer: {
    backgroundColor: "#ebf8ff",
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  medicosLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4299e1",
    marginBottom: 6,
  },
  medicosText: {
    fontSize: 12,
    color: "#4a5568",
    marginLeft: 12,
    marginBottom: 2,
  },
  familiarContainer: {
    backgroundColor: "#f0fff4",
    padding: 12,
    borderRadius: 12,
  },
  familiarLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#48bb78",
    marginBottom: 4,
  },
  familiarText: {
    fontSize: 12,
    color: "#4a5568",
  },
  modulesContainer: {
    padding: 16,
    marginBottom: 20,
  },
  modulesTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2d3748",
    marginBottom: 16,
  },
  modulesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  moduleCard: {
    width: "31%",
    borderRadius: 16,
    padding: 14,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  moduleIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  moduleTitle: {
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
});

export default function MedicalPatientScreen(props) {return <PatientDetailScreen key={`${props.route?.params?.id_atencion}_${props.route?.params?.Id_exp}`} {...props} />;}
