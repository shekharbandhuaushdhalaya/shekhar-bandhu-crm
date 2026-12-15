import { formatDate } from '../utils/format';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import React, { useState, useRef } from 'react';
import { View, Pressable, Modal, Platform, Dimensions, type GestureResponderEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../utils/themeContext';
import { Radius, Typography, Shadows, Spacing, LightColors, withAlpha, Bold, Heavy, Regular, Semibold } from '../constants/theme';
import { StyleSheet } from 'react-native';

interface CustomDatePickerProps {
  value: string; // ISO date string "YYYY-MM-DD"
  onChange: (date: string) => void;
  label?: string;
  placeholder?: string;
  compact?: boolean;
  iconOnly?: boolean;
  alignRight?: boolean;
  height?: number;
}

export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
  value,
  onChange,
  label,
  placeholder = 'Select Date',
  compact = false,
  iconOnly = false,
  alignRight = false,
  height,
}) => {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<View>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null);

  const currentDateObj = value ? new Date(value) : new Date();
  const [viewYear, setViewYear] = useState(currentDateObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(currentDateObj.getMonth());

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();

  const calendarDays = [];
  for (let i = 0; i < firstDayIndex; i++) {
    calendarDays.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    calendarDays.push(d);
  }

  const handleOpen = (e?: GestureResponderEvent) => {
    const d = value ? new Date(value) : new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());

    if (Platform.OS === 'web' && e?.currentTarget) {
      const rect = (e.currentTarget as unknown as HTMLElement).getBoundingClientRect();
      const popoverWidth = 280;
      const windowWidth = window.innerWidth;
      const windowHeight = window.innerHeight;

      let leftPos = alignRight ? rect.right - popoverWidth : rect.left;
      if (leftPos + popoverWidth > windowWidth - 12) {
        leftPos = windowWidth - popoverWidth - 12;
      }
      if (leftPos < 12) {
        leftPos = 12;
      }

      let topPos = rect.bottom + 6;
      // If near bottom of screen, open above trigger
      if (topPos + 320 > windowHeight) {
        topPos = Math.max(12, rect.top - 310);
      }

      setPopoverCoords({ top: topPos, left: leftPos });
      setOpen(true);
    } else if (triggerRef.current) {
      triggerRef.current.measureInWindow((x, y, width, height) => {
        const popoverWidth = 280;
        const windowWidth = Dimensions.get('window').width;
        const windowHeight = Dimensions.get('window').height;

        let leftPos = alignRight ? x + width - popoverWidth : x;
        if (leftPos + popoverWidth > windowWidth - 12) {
          leftPos = windowWidth - popoverWidth - 12;
        }
        if (leftPos < 12) {
          leftPos = 12;
        }

        let topPos = y + height + 6;
        if (topPos + 320 > windowHeight) {
          topPos = Math.max(12, y - 310);
        }

        setPopoverCoords({ top: topPos, left: leftPos });
        setOpen(true);
      });
    } else {
      setPopoverCoords({ top: 120, left: 20 });
      setOpen(true);
    }
  };

  const handleMonthChange = (offset: number) => {
    let nextMonth = viewMonth + offset;
    let nextYear = viewYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setViewMonth(nextMonth);
    setViewYear(nextYear);
  };

  const handleSelectDay = (day: number) => {
    const yyyy = viewYear;
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    onChange(`${yyyy}-${mm}-${dd}`);
    setOpen(false);
  };

  const formattedLabel = value 
    ? formatDate(value, 'day')
    : placeholder;

  return (
    <View style={compact ? styles.triggerCompact : styles.triggerFull}>
      {label ? (
        <Text style={styles.label}>
          {label}
        </Text>
      ) : null}

      <TouchableOpacity
        ref={triggerRef}
        activeOpacity={0.7}
        style={[
          styles.trigger,
          compact ? styles.triggerPaddingCompact : styles.triggerPaddingFull,
          { height: height ? height : (compact ? 36 : 40) },
          value ? styles.triggerFilled : styles.triggerEmpty,
        ]}
        onPress={(e) => handleOpen(e)}
      >
        <Ionicons name="calendar" size={compact ? 14 : 16} color={value ? colors.primary : colors.text.muted} />
        {!iconOnly && (
          <Text style={[styles.triggerLabel, compact ? styles.triggerLabelCompact : styles.triggerLabelFull, value ? styles.triggerLabelFilled : styles.triggerLabelEmpty]} numberOfLines={1}>
            {formattedLabel}
          </Text>
        )}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={12} color={colors.text.muted} />
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        animationType="none"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[
              styles.popover,
              { top: popoverCoords ? popoverCoords.top : 100, left: popoverCoords ? popoverCoords.left : 20 },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {/* Calendar Header */}
            <View style={styles.calendarHeader}>
              <TouchableOpacity onPress={() => handleMonthChange(-1)} style={styles.monthButton}>
                <Ionicons name="chevron-back" size={16} color={colors.text.primary} />
              </TouchableOpacity>
              <Text style={styles.monthLabel}>
                {monthNames[viewMonth]} {viewYear}
              </Text>
              <TouchableOpacity onPress={() => handleMonthChange(1)} style={styles.monthButton}>
                <Ionicons name="chevron-forward" size={16} color={colors.text.primary} />
              </TouchableOpacity>
            </View>

            {/* Weekday Labels */}
            <View style={styles.weekdayRow}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(w => (
                <Text key={w} style={styles.weekdayLabel}>{w}</Text>
              ))}
            </View>

            {/* Day Grid */}
            <View style={styles.dayGrid}>
              {calendarDays.map((dayNum, i) => {
                if (dayNum === null) {
                  return <View key={`empty-${i}`} style={styles.dayCell} />;
                }

                const dateStringCheck = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const isSelected = value === dateStringCheck;

                const today = new Date();
                const isToday = today.getDate() === dayNum && today.getMonth() === viewMonth && today.getFullYear() === viewYear;

                return (
                  <TouchableOpacity
                    key={`day-${dayNum}`}
                    style={[
                      styles.dayCell,
                      styles.dayCellCentered,
                      isSelected ? styles.daySelected : isToday ? styles.dayToday : null,
                    ]}
                    onPress={() => handleSelectDay(dayNum)}
                  >
                    <Text style={[styles.dayText, isSelected ? styles.dayTextSelected : isToday ? styles.dayTextToday : null]}>
                      {dayNum}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Footer */}
            <View style={styles.popoverFooter}>
              <TouchableOpacity onPress={() => { onChange(new Date().toISOString().split('T')[0]); setOpen(false); }}>
                <Text style={styles.footerToday}>Today</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setOpen(false)}>
                <Text style={styles.footerClose}>Close</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  triggerFull: { width: '100%' },
  triggerCompact: { width: undefined },
  label: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xs },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  triggerPaddingCompact: { paddingHorizontal: Spacing.sm },
  triggerPaddingFull: { paddingHorizontal: Spacing.md },
  triggerFilled: { backgroundColor: withAlpha(colors.primary, 0.051), borderColor: withAlpha(colors.primary, 0.251) },
  triggerEmpty: { backgroundColor: colors.bg.primary, borderColor: colors.border },
  triggerLabel: { flex: 1 },
  triggerLabelCompact: { fontSize: Typography.bodySm.fontSize },
  triggerLabelFull: { fontSize: Typography.body.fontSize },
  triggerLabelFilled: { color: colors.text.primary, ...Bold },
  triggerLabelEmpty: { color: colors.text.muted, ...Regular },
  backdrop: { flex: 1, backgroundColor: 'transparent' },
  popover: {
    position: 'absolute',
    width: 280,
    padding: Spacing.lg,
    zIndex: 999999,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? { boxShadow: '0px 10px 30px rgba(0,0,0,0.2)' } : { ...Shadows.modal }),
  },
  calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  monthButton: { padding: Spacing.sm, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary },
  monthLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  weekdayRow: { flexDirection: 'row', marginBottom: Spacing.sm },
 weekdayLabel: { ...Typography.eyebrow, flex: 1, textAlign: 'center', color: colors.text.muted },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.28%', height: 32 },
  dayCellCentered: { justifyContent: 'center', alignItems: 'center', borderRadius: Radius.sm },
  daySelected: { backgroundColor: colors.primary },
  dayToday: { borderWidth: 1, borderColor: colors.primary },
 dayText: { ...Typography.bodySm, color: colors.text.primary },
  dayTextSelected: { ...Heavy, color: colors.onPrimary },
  dayTextToday: { ...Heavy },
  popoverFooter: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerToday: { ...Typography.caption, color: colors.primary },
  footerClose: { ...Typography.caption, color: colors.text.muted },
});
