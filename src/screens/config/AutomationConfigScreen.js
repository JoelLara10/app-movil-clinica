import { normalizeAutomation } from '../../utils/configValidation';
import useConfigurationRequests from '../../hooks/useConfigurationRequests';
import NursingConnectionStatus from '../../components/NursingConnectionStatus';
import React, { useEffect, useState, useRef } from 'react';
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import ConfigHeader from './ConfigHeader';
import { configStyles as styles } from './ConfigStyles';
import configurationService from '../../services/configurationService';
import { useLanguage } from '../../context/LanguageContext';

const defaults = { activo: false, tipo: 'completa', formato: 'json', intervalo: 1440, colecciones: [], max_backups: 4 };

const Choice = ({ value, label, current, onPress }) => (
  <TouchableOpacity style={[styles.optionChip, current === value && styles.optionChipActive]} onPress={() => onPress(value)}>
    <Text style={[styles.optionText, current === value && styles.optionTextActive]}>{label}</Text>
  </TouchableOpacity>
);

export default function AutomationConfigScreen({ navigation }) {
  const { t } = useLanguage();
  const requests = useConfigurationRequests('config:AutomationConfigScreen');
  const [form, setForm] = useState(defaults);
  const dirty = useRef(false);
  const loaded = useRef(false);
  const updateForm = value => { dirty.current = true; setForm(value); };
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    let config, names;
    const apply = () => {
      if (!config || !names) return;
      loaded.current = true;
      setCollections(names);
      if (!dirty.current) setForm({ ...defaults, ...config, colecciones: config.colecciones?.length ? config.colecciones : names });
      setLoading(false);
    };
    await Promise.all([
      requests.load('/backup/automation', data => { config = data; apply(); }, value => value && typeof value === 'object' && !Array.isArray(value) && typeof value.activo === 'boolean' && Array.isArray(value.colecciones)),
      requests.load('/backup/collections', data => { names = data; apply(); }),
    ]);
    if (requests.current()) setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const toggle = (name) => updateForm((old) => ({
    ...old,
    colecciones: old.colecciones.includes(name) ? old.colecciones.filter((item) => item !== name) : [...old.colecciones, name],
  }));

  const save = async () => {
    return requests.run(async () => {
    if (!loaded.current) return;
    const payload = normalizeAutomation(form, collections);
    if (!payload) return setMessage(t('config.automationInvalid'));
    setLoading(true);
    try {
      const result = await configurationService.automation.update(payload);
      const saved = normalizeAutomation(result, collections);
      if (!saved) throw new Error('invalid_response');
      dirty.current = false; setForm(saved); setMessage(t('config.automationSaved'));
    } catch (error) { requests.report(error, setMessage); }
    finally { setLoading(false); }

    });
  };

  if (requests.connection.denied) return <NursingConnectionStatus {...requests.connection} />;

  return (
    <ScrollView style={styles.container}>
      <ConfigHeader title={t('config.automationTitle')} navigation={navigation} onRefresh={load} />
      <NursingConnectionStatus {...requests.connection} />
      <View style={styles.content}>
        <View style={styles.card}>
          <View style={styles.between}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t('config.automationAutoBackups')}</Text>
              <Text style={styles.cardSubtitle}>{t('config.automationAutoBackupsDesc')}</Text>
            </View>
            <Switch value={form.activo} onValueChange={(activo) => updateForm({ ...form, activo })} />
          </View>
        </View>

        <Text style={styles.label}>{t('config.backupType')}</Text>
        <View style={styles.wrapRow}>
          <Choice value="completa" label={t('config.backupFull')} current={form.tipo} onPress={(tipo) => updateForm({ ...form, tipo })} />
          <Choice value="incremental" label={t('config.backupIncremental')} current={form.tipo} onPress={(tipo) => updateForm({ ...form, tipo })} />
          <Choice value="diferencial" label={t('config.backupDifferential')} current={form.tipo} onPress={(tipo) => updateForm({ ...form, tipo })} />
        </View>

        <Text style={styles.label}>{t('config.backupFormat')}</Text>
        <View style={styles.wrapRow}>
          {[['json', 'JSON'], ['csv', 'CSV'], ['xlsx', 'Excel'], ['pdf', 'PDF']].map(([v, l]) => (
            <Choice key={v} value={v} label={l} current={form.formato} onPress={(formato) => updateForm({ ...form, formato })} />
          ))}
        </View>

        <Text style={styles.label}>{t('config.automationInterval')}</Text>
        <TextInput style={styles.input} keyboardType="number-pad" value={String(form.intervalo)} onChangeText={(intervalo) => updateForm({ ...form, intervalo })} />

        <Text style={styles.label}>{t('config.automationMaxBackups')}</Text>
        <TextInput style={styles.input} keyboardType="number-pad" value={String(form.max_backups)} onChangeText={(max_backups) => updateForm({ ...form, max_backups })} />

        <View style={styles.between}>
          <Text style={styles.sectionTitle}>{t('config.backupCollections')} ({form.colecciones.length}/{collections.length})</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => updateForm({ ...form, colecciones: form.colecciones.length === collections.length ? [] : collections })}>
            <Text style={styles.secondaryText}>{form.colecciones.length === collections.length ? t('config.backupNone') : t('config.backupAll')}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.wrapRow}>
          {collections.map((name) => (
            <Choice key={name} value={name} label={name} current={form.colecciones.includes(name) ? name : ''} onPress={() => toggle(name)} />
          ))}
        </View>

        <TouchableOpacity disabled={loading} style={[styles.primaryButton, loading && styles.disabled]} onPress={save}>
          <Text style={styles.primaryText}>{loading ? t('config.automationSaving') : t('config.automationSave')}</Text>
        </TouchableOpacity>

        {!!message && <View style={styles.messageBox}><Text style={styles.messageText}>{message}</Text></View>}
      </View>
    </ScrollView>
  );
}
