import useConfigurationRequests from '../../hooks/useConfigurationRequests';
import NursingConnectionStatus from '../../components/NursingConnectionStatus';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import ConfigHeader from './ConfigHeader';
import { configStyles as styles } from './ConfigStyles';
import { clearConfigCache } from './configCache';
import configurationService from '../../services/configurationService';
import { useLanguage } from '../../context/LanguageContext';
import DatePickerField from '../../components/DatePickerField';

const ITEMS_PER_PAGE = 5;
const ROLE_OPTIONS = [
  { value: 'admin', key: 'roleAdmin' },
  { value: 'administrativo', key: 'roleAdministrative' },
  { value: 'medico', key: 'roleMedical' },
  { value: 'enfermero', key: 'roleNurse' },
  { value: 'estudios', key: 'roleStudies' },
];
const canonicalRole = (role) => role === 'enfermeria' ? 'enfermero' : role;
const roleLabel = (role, t) => {
  const option = ROLE_OPTIONS.find((item) => item.value === canonicalRole(role));
  return option ? t('config.' + option.key) : role || '-';
};
const emptyForm = { curp: '', nombre: '', papell: '', sapell: '', fecnac: '', telefono: '', matricula: '', cedula: '', cargo: '', email: '', preguntaSeguridad: '', username: '', password: '', role: 'medico' };
const getTotalPages = (data) => Math.max(1, Math.ceil(data.length / ITEMS_PER_PAGE));
const getPagedData = (data, page) => data.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

export default function UsuariosConfigScreen({ navigation }) {
  const { t } = useLanguage();
  const requests = useConfigurationRequests('config:UsuariosConfigScreen');
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingUser, setEditingUser] = useState(null);
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [rolePickerVisible, setRolePickerVisible] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await requests.load('/auth/users', data => { const rows = Array.isArray(data) ? data : data.data; setUsuarios(rows.map(user => ({...user, role: canonicalRole(user.role || user.rol)}))); setLoading(false); }, value => Array.isArray(value) || Array.isArray(value?.data));
    if (requests.current()) setLoading(false);
    return result;
  }, []);

  useEffect(() => { clearConfigCache().catch(() => {}); load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true); setPage(1);
    await load(true);
    setRefreshing(false);
  }, [load]);

  const paged = useMemo(() => getPagedData(usuarios, page), [usuarios, page]);
  const totalPages = getTotalPages(usuarios);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingUser(null);
  };

  const startEdit = (user) => {
    setEditingUser(user);
    setForm({
      ...emptyForm,
      curp: user.curp || '',
      nombre: user.nombre || '',
      papell: user.papell || '',
      sapell: user.sapell || '',
      fecnac: user.fecnac || '',
      telefono: user.telefono || '',
      matricula: user.matricula || '',
      cedula: user.cedula || '',
      cargo: user.cargo || '',
      email: user.email || '',
      preguntaSeguridad: user.pregunta_seguridad || user.preguntaSeguridad || '',
      username: user.username || user.usuario || '',
      role: canonicalRole(user.role || user.rol) || 'medico',
      password: '',
    });
  };

  const save = async () => {
    return requests.run(async () => {
    const username = form.username.trim();
    const nombre = form.nombre.trim();
    if (!nombre || !username || !form.role || (!editingUser && !form.password)) {
      Alert.alert(t('config.userMissingData'), t('config.userMissingDataMsg'));
      return;
    }
    const passwordBytes = Array.from(form.password).reduce((total, char) => {
      const code = char.codePointAt(0); return total + (code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4);
    }, 0);
    if (passwordBytes > 72) return Alert.alert(t('config.error'), t('config.userCredentialLength'));
    try {
      if (editingUser) {
        const id = editingUser.id || editingUser._id;
        if (!id) return Alert.alert(t('config.error'), t('config.userIdNotFound'));
        const payload = {
          curp: form.curp,
          nombre,
          papell: form.papell,
          sapell: form.sapell,
          fecnac: form.fecnac,
          telefono: form.telefono,
          matricula: form.matricula,
          cedula: form.cedula,
          cargo: form.cargo,
          email: form.email,
          preguntaSeguridad: form.preguntaSeguridad,
          username,
          role: canonicalRole(form.role),
        };
        if (form.password) payload.password = form.password;
        await configurationService.users.update(id, payload);
        resetForm();
        await load();
        Alert.alert(t('config.userSavedTitle'), t('config.userUpdated'));
      } else {
        const response = await configurationService.users.create({ ...form, nombre, username, role: canonicalRole(form.role) });
        const created = { ...(response?.user || response || {}) };
        delete created.password;
        const nextUsers = [{ ...created, role: canonicalRole(created.role || form.role) }, ...usuarios.filter((user) => user.username !== username)];

        setUsuarios(nextUsers);
        resetForm();
        setPage(1);
        Alert.alert(t('config.userSavedTitle'), t('config.userSaved'));
      }
    } catch (error) { requests.report(error, message => Alert.alert(t('config.error'), message)); }

    });
  };

  const toggleUser = async (user, activo) => {
    return requests.run(async () => {
    const id = user.id || user._id;
    if (!id) return Alert.alert(t('config.error'), t('config.userIdNotFound'));
    try { await configurationService.users.update(id, { activo }); await load(); }
    catch (error) { requests.report(error, message => Alert.alert(t('config.error'), message)); }

    });
  };

  const remove = (user) => Alert.alert(t('config.deleteUserTitle'), t('config.deleteUserMsg'), [
    { text: t('config.cancel'), style: 'cancel' },
    { text: t('config.delete'), style: 'destructive', onPress: async () => {
    return requests.run(async () => {
      const id = user.id || user._id;
      if (!id) return Alert.alert(t('config.error'), t('config.userIdNotFound'));
      try { await configurationService.users.remove(id); await load(); }
      catch (error) { requests.report(error, message => Alert.alert(t('config.error'), message)); }

    });
  } },
  ]);

  if (requests.connection.denied) return <NursingConnectionStatus {...requests.connection} />;

  return (
    <ScrollView style={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <ConfigHeader title={t('config.usersTitle')} navigation={navigation} onRefresh={onRefresh} />
      <NursingConnectionStatus {...requests.connection} />
      {loading && <Text>{t('common.loading')}</Text>}
      <View style={styles.content}>
        <Text style={styles.sectionTitle}>👥 {editingUser ? t('config.editUser') : t('config.registerUser')}</Text>
        <View style={styles.card}>
          <View style={styles.sectionBox}>
            <Text style={styles.subTitle}>{t('config.personalData')}</Text>
            <Text style={styles.label}>{t('config.curp')}</Text>
            <TextInput style={styles.input} value={form.curp} onChangeText={(v) => setForm({ ...form, curp: v.toUpperCase() })} placeholder={t('config.curpPlaceholder')} />
            <Text style={styles.label}>{t('config.firstName')}</Text>
            <TextInput style={styles.input} value={form.nombre} onChangeText={(v) => setForm({ ...form, nombre: v })} placeholder={t('config.firstNamePlaceholder')} />
            <Text style={styles.label}>{t('config.firstLastName')}</Text>
            <TextInput style={styles.input} value={form.papell} onChangeText={(v) => setForm({ ...form, papell: v })} placeholder={t('config.firstLastNamePlaceholder')} />
            <Text style={styles.label}>{t('config.secondLastName')}</Text>
            <TextInput style={styles.input} value={form.sapell} onChangeText={(v) => setForm({ ...form, sapell: v })} placeholder={t('config.secondLastNamePlaceholder')} />
            <DatePickerField label={t('config.birthDate')} value={form.fecnac} onChange={(fecnac) => setForm((current) => ({ ...current, fecnac }))} placeholder={t('config.birthDatePlaceholder')} />
            <Text style={styles.label}>{t('config.phone')}</Text>
            <TextInput style={styles.input} value={form.telefono} onChangeText={(v) => setForm({ ...form, telefono: v })} placeholder={t('config.phonePlaceholder')} keyboardType="phone-pad" />
            <Text style={styles.label}>{t('config.matricula')}</Text>
            <TextInput style={styles.input} value={form.matricula} onChangeText={(v) => setForm({ ...form, matricula: v })} placeholder={t('config.matriculaPlaceholder')} />
            <Text style={styles.label}>{t('config.cedula')}</Text>
            <TextInput style={styles.input} value={form.cedula} onChangeText={(v) => setForm({ ...form, cedula: v })} placeholder={t('config.cedulaPlaceholder')} />
          </View>

          <View style={styles.sectionBox}>
            <Text style={styles.subTitle}>{t('config.systemData')}</Text>
            <Text style={styles.label}>{t('config.cargo')}</Text>
            <TextInput style={styles.input} value={form.cargo} onChangeText={(v) => setForm({ ...form, cargo: v })} placeholder={t('config.cargoPlaceholder')} />
            <Text style={styles.label}>{t('config.email')}</Text>
            <TextInput style={styles.input} value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} placeholder={t('config.emailPlaceholder')} autoCapitalize="none" keyboardType="email-address" />
            <Text style={styles.label}>{t('config.securityQuestion')}</Text>
            <TextInput style={styles.input} value={form.preguntaSeguridad} onChangeText={(v) => setForm({ ...form, preguntaSeguridad: v })} placeholder={t('config.securityQuestionPlaceholder')} />
            <Text style={styles.label}>{t('config.username')}</Text>
            <TextInput style={styles.input} value={form.username} onChangeText={(v) => setForm({ ...form, username: v })} placeholder={t('config.usernamePlaceholder')} autoCapitalize="none" />
            <Text style={styles.label}>{t('config.password')}</Text>
            <TextInput style={styles.input} value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} placeholder={editingUser ? t('config.passwordOptionalPlaceholder') : t('config.passwordPlaceholder')} secureTextEntry />
            <Text style={styles.label}>{t('config.role')}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('config.role')} style={styles.input} onPress={() => setRolePickerVisible(true)}><Text>{roleLabel(form.role, t)}</Text></TouchableOpacity>
          </View>

          <View style={styles.actionBar}>
            <TouchableOpacity style={styles.secondaryButton} onPress={resetForm}><Text style={styles.secondaryText}>{t('config.cancel')}</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.primaryButton, { paddingHorizontal: 22 }]} onPress={save}><Text style={styles.primaryText}>💾 {editingUser ? t('config.updateUser') : t('config.saveUser')}</Text></TouchableOpacity>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('config.usersRegistered')}</Text>
        {usuarios.length === 0 && <Text style={styles.emptyText}>{t('config.noUsersRegistered')}</Text>}
        {paged.map((u) => (
          <View key={u.id} style={styles.card}>
            <View style={styles.between}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{u.nombre || '-'} {u.papell || ''}</Text>
                <Text style={styles.cardSubtitle}>{t('config.username')}: {u.username || u.usuario} · {t('config.role')}: {roleLabel(u.role || u.rol, t)}</Text>
                {!!u.email && <Text style={styles.cardSubtitle}>{t('config.email')}: {u.email}</Text>}
                {!!u.telefono && <Text style={styles.cardSubtitle}>{t('config.phone')}: {u.telefono}</Text>}
              </View>
              <Switch value={!!u.activo} onValueChange={(activo) => toggleUser(u, activo)} />
            </View>
            <View style={[styles.between, { marginTop: 12 }]}>
              <View style={styles.badge}><Text style={styles.badgeText}>{u.activo ? t('config.active') : t('config.inactive')}</Text></View>
              <View style={{ flexDirection: 'row', gap: 8 }}><TouchableOpacity style={styles.secondaryButton} onPress={() => startEdit(u)}><Text style={styles.secondaryText}>{t('config.edit')}</Text></TouchableOpacity><TouchableOpacity style={styles.dangerButton} onPress={() => remove(u)}><Text style={styles.dangerText}>{t('config.delete')}</Text></TouchableOpacity></View>
            </View>
          </View>
        ))}

        {usuarios.length > ITEMS_PER_PAGE && (
          <View style={styles.pagination}>
            <TouchableOpacity style={styles.secondaryButton} disabled={page === 1} onPress={() => setPage(page - 1)}><Text style={styles.secondaryText}>‹</Text></TouchableOpacity>
            <Text style={styles.pageText}>{page} / {totalPages}</Text>
            <TouchableOpacity style={styles.secondaryButton} disabled={page === totalPages} onPress={() => setPage(page + 1)}><Text style={styles.secondaryText}>›</Text></TouchableOpacity>
          </View>
        )}
      </View>
      <Modal transparent animationType="fade" visible={rolePickerVisible} onRequestClose={() => setRolePickerVisible(false)}>
        <Pressable style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(15, 23, 42, 0.45)' }} onPress={() => setRolePickerVisible(false)}>
          <Pressable style={{ backgroundColor: '#fff', borderRadius: 16, padding: 18 }} onPress={(event) => event.stopPropagation()}>
            <Text style={[styles.subTitle, { marginBottom: 10 }]}>{t('config.selectRole')}</Text>
            {ROLE_OPTIONS.map((option) => (
              <TouchableOpacity key={option.value} accessibilityRole="button" style={[styles.input, { justifyContent: 'center', marginBottom: 8 }]} onPress={() => {
                setForm((current) => ({ ...current, role: option.value }));
                setRolePickerVisible(false);
              }}>
                <Text>{t('config.' + option.key)}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setRolePickerVisible(false)} style={{ padding: 10, alignItems: 'center' }}>
              <Text>{t('config.cancel')}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}
