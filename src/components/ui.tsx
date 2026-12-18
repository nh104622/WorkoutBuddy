import { Lucide, type LucideIconName } from '@react-native-vector-icons/lucide';
import { useMemo, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type PressableInstance,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextProps,
  type TextInputProps,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../lib/app-theme';
import { getDropdownLayout, type DropdownAnchor } from './dropdown-layout';

export function AppPage({
  children,
  contentContainerStyle,
  keyboard = false,
}: PropsWithChildren<{
  contentContainerStyle?: ViewStyle;
  keyboard?: boolean;
}>) {
  const { theme } = useAppTheme();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={[styles.page, { backgroundColor: theme.background }, contentContainerStyle]}
        keyboardShouldPersistTaps={keyboard ? 'handled' : 'never'}
        automaticallyAdjustKeyboardInsets={keyboard}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenTitle({
  title,
  subtitle,
  eyebrow,
  trailing,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  trailing?: ReactNode;
}) {
  const { theme } = useAppTheme();
  return (
    <View style={styles.titleRow}>
      <View style={styles.titleCopy}>
        {eyebrow ? <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>{eyebrow}</Text> : null}
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</Text> : null}
      </View>
      {trailing}
    </View>
  );
}

export function AppTopBar({
  showProfile = true,
  showBack = false,
  onBack,
}: {
  showProfile?: boolean;
  showBack?: boolean;
  onBack?: () => void;
}) {
  const { theme, t } = useAppTheme();
  return (
    <View style={styles.topBar}>
      <View style={styles.brandGroup}>
        {showBack ? (
          <AppIconButton
            name="arrow-left"
            onPress={onBack ?? (() => router.back())}
            accessibilityLabel={t('common.back')}
          />
        ) : null}
        <Text style={[styles.brand, { color: theme.text }]}>{t('brand.name')}</Text>
      </View>
      {showProfile ? (
        <AppIconButton
          name="user-round"
          onPress={() => router.push('/settings')}
          accessibilityLabel={t('common.profile')}
        />
      ) : null}
    </View>
  );
}

export function SectionTitle({ children }: PropsWithChildren) {
  const { theme } = useAppTheme();
  return <Text style={[styles.sectionTitle, { color: theme.text }]}>{children}</Text>;
}

export function AppCard({
  children,
  style,
}: PropsWithChildren<{ style?: ViewStyle }>) {
  const { theme } = useAppTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

export function Collapsible({
  title,
  summary,
  expanded,
  onToggle,
  trailing,
  children,
}: PropsWithChildren<{
  title: string;
  summary?: string;
  expanded: boolean;
  onToggle: () => void;
  trailing?: ReactNode;
}>) {
  const { theme } = useAppTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 14, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surfaceMuted }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={summary ? `${title}, ${summary}` : title}
          accessibilityState={{ expanded }}
          onPress={onToggle}
          style={{ flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 }}
        >
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
            {summary ? <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{summary}</Text> : null}
          </View>
          <Lucide name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.textSecondary} />
        </Pressable>
        {trailing ? <View style={{ paddingRight: 8 }}>{trailing}</View> : null}
      </View>
      {expanded ? <View style={{ padding: 12, gap: 8 }}>{children}</View> : null}
    </View>
  );
}

export function NumberSelect({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const { theme } = useAppTheme();
  const [visible, setVisible] = useState(false);
  const anchorRef = useRef<PressableInstance>(null);
  const [anchor, setAnchor] = useState<DropdownAnchor | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <AppLabel>{label}</AppLabel>
      <Pressable
        ref={anchorRef}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: visible }}
        onPress={() => anchorRef.current?.measureInWindow((x, y, width, height) => {
          setAnchor({ x, y, width, height });
          setVisible(true);
        })}
        style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, borderWidth: 1, borderColor: theme.border, borderRadius: 14, backgroundColor: theme.surfaceMuted }}
      >
        <Text style={{ color: theme.text, fontSize: 15 }}>{value}</Text>
        <Lucide name={visible ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
      </Pressable>
      <DropdownOverlay visible={visible} anchor={anchor} desiredHeight={Math.min(max * 48, 288)} minWidth={120} onClose={() => setVisible(false)}>
        <FlatList
          data={Array.from({ length: max }, (_, index) => index + 1)}
          keyExtractor={(option) => String(option)}
          keyboardShouldPersistTaps="always"
          renderItem={({ item: option }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${option}`}
              accessibilityState={{ selected: option === value }}
              onPress={() => { onChange(option); setVisible(false); }}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, backgroundColor: option === value ? theme.accentSoft : theme.surface }}
            >
              <Text style={{ color: option === value ? theme.accent : theme.text, fontSize: 15 }}>{option}</Text>
            </Pressable>
          )}
        />
      </DropdownOverlay>
    </View>
  );
}

function DropdownOverlay({
  visible,
  anchor,
  desiredHeight,
  minWidth,
  onClose,
  children,
}: PropsWithChildren<{
  visible: boolean;
  anchor: DropdownAnchor | null;
  desiredHeight: number;
  minWidth: number;
  onClose: () => void;
}>) {
  const { theme, t } = useAppTheme();
  const dimensions = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null);
  const layout = anchor ? getDropdownLayout(anchor, viewport ?? dimensions, desiredHeight, minWidth, insets.top, insets.bottom) : null;
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'height' : undefined}
        style={{ flex: 1 }}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setViewport({ width, height });
        }}
      >
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.cancel')} onPress={onClose} style={StyleSheet.absoluteFill} />
        {layout ? (
          <View style={{ position: 'absolute', ...layout, borderWidth: 1, borderColor: theme.border, borderRadius: 12, backgroundColor: theme.surface, overflow: 'hidden', elevation: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
            {children}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function InlineExerciseSelect({
  value,
  placeholder,
  searchPlaceholder,
  options,
  search,
  onSearch,
  onSelect,
  onCustom,
}: {
  value: string;
  placeholder: string;
  searchPlaceholder: string;
  options: { id: string; name: string }[];
  search: string;
  onSearch: (value: string) => void;
  onSelect: (id: string) => void;
  onCustom?: () => void;
}) {
  const { theme, t } = useAppTheme();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<PressableInstance>(null);
  const [anchor, setAnchor] = useState<DropdownAnchor | null>(null);
  const sortedOptions = useMemo(() => [...options].sort((a, b) => a.name.localeCompare(b.name)), [options]);
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        ref={anchorRef}
        accessibilityRole="button"
        accessibilityLabel={value || placeholder}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          onSearch('');
          anchorRef.current?.measureInWindow((x, y, width, height) => {
            setAnchor({ x, y, width, height });
            setOpen(true);
          });
        }}
        style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: theme.border, borderRadius: 14, backgroundColor: theme.surfaceMuted }}
      >
        <Text style={{ color: value ? theme.text : theme.textSecondary, flex: 1, fontSize: 15 }}>{value || placeholder}</Text>
        <Lucide name={open ? 'chevron-up' : 'chevron-down'} size={20} color={theme.textSecondary} />
      </Pressable>
      <DropdownOverlay visible={open} anchor={anchor} desiredHeight={320} minWidth={240} onClose={() => setOpen(false)}>
        <View style={{ flex: 1 }}>
          <AppInput value={search} onChangeText={onSearch} placeholder={searchPlaceholder} style={{ margin: 6 }} />
          <FlatList
            data={sortedOptions}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="always"
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" onPress={() => { onSelect(item.id); setOpen(false); }} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, borderBottomWidth: 1, borderColor: theme.border }}>
                <Text style={{ color: theme.text, fontSize: 15 }}>{item.name}</Text>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={{ color: theme.textSecondary, padding: 14 }}>{t('library.empty')}</Text>}
          />
          {onCustom ? (
            <Pressable accessibilityRole="button" onPress={() => { onCustom(); setOpen(false); }} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, borderTopWidth: 1, borderColor: theme.border }}>
              <Text style={{ color: theme.accent, fontWeight: '700' }}>{t('workout.customExercise')}</Text>
            </Pressable>
          ) : null}
        </View>
      </DropdownOverlay>
    </View>
  );
}

export function AppLabel({ children }: PropsWithChildren) {
  const { theme } = useAppTheme();
  return <Text style={[styles.label, { color: theme.textSecondary }]}>{children}</Text>;
}

export function AppText({
  children,
  style,
  accessibilityRole,
}: PropsWithChildren<{
  style?: object;
  accessibilityRole?: TextProps['accessibilityRole'];
}>) {
  const { theme } = useAppTheme();
  return (
    <Text accessibilityRole={accessibilityRole} style={[{ color: theme.text, fontSize: 15, lineHeight: 21 }, style]}>
      {children}
    </Text>
  );
}

export function AppInput({
  style,
  placeholderTextColor,
  ...props
}: TextInputProps) {
  const { theme } = useAppTheme();
  return (
    <TextInput
      {...props}
      placeholderTextColor={placeholderTextColor ?? theme.textSecondary}
      style={[
        styles.input,
        {
          backgroundColor: theme.surfaceMuted,
          borderColor: theme.border,
          color: theme.text,
        },
        style,
      ]}
    />
  );
}

export function AppButton({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  icon?: LucideIconName;
  variant?: 'primary' | 'secondary' | 'quiet';
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { theme } = useAppTheme();
  const primary = variant === 'primary';
  const quiet = variant === 'quiet';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? theme.accent : quiet ? 'transparent' : theme.surfaceMuted,
          borderColor: quiet ? 'transparent' : theme.border,
          opacity: disabled ? 0.55 : pressed ? 0.78 : 1,
        },
      ]}
    >
      {icon ? <Lucide name={icon} size={18} color={primary ? theme.onAccent : theme.text} /> : null}
      <Text style={[styles.buttonText, { color: primary ? theme.onAccent : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export function AppIconButton({
  name,
  onPress,
  accessibilityLabel,
}: {
  name: LucideIconName;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.iconButton, { backgroundColor: theme.surfaceMuted }]}
    >
      <Lucide name={name} size={20} color={theme.text} />
    </Pressable>
  );
}

export function ChoiceChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.accentSoft : theme.surfaceMuted,
          borderColor: selected ? theme.accent : theme.border,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? theme.accent : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 4,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brand: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.35,
  },
  titleCopy: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
  },
  button: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  iconButton: {
    height: 42,
    width: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
