import { useLanguage } from './Language';
import { useId } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { bottleLevel, bottleText, type BottleSection } from '../utils/preference-bottles';

const SHAPE = 'M35 10 C35 5 40 0 50 0 C60 0 65 5 65 10 V40 C65 45 70 50 80 60 C95 75 100 90 100 110 C100 135 80 150 50 150 C20 150 0 135 0 110 C0 90 5 75 20 60 C30 50 35 45 35 40 V10 Z';
const DRAG_HOLD_MS = 220;

export function resolveBottleTextStyle(textColor?: string): { color: string } | undefined {
  const resolved = textColor?.trim();
  return resolved ? { color: resolved } : undefined;
}

function PreferenceBottle({ label, level, color, onChange, textColor }: {
  label: string; level: number; color: string; onChange?: (level: number) => void; textColor?: string;
}) {
  const { t } = useLanguage();
  const textStyle = resolveBottleTextStyle(textColor);
  const maskId = `bottle-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const dragStartLevel = useSharedValue(level);
  const lastStep = useSharedValue(level);
  const isDragging = useSharedValue(false);
  const suppressNextPress = useSharedValue(false);

  const emitLevel = (next: number) => {
    onChange?.(next);
  };

  // Require a brief hold before vertical drag so normal page scrolling never steals touches.
  const panGesture = Gesture.Pan()
    .enabled(!!onChange)
    .activateAfterLongPress(DRAG_HOLD_MS)
    .onBegin(() => {
      dragStartLevel.value = level;
      lastStep.value = level;
    })
    .onStart(() => {
      isDragging.value = true;
      suppressNextPress.value = true;
    })
    .onUpdate((event) => {
      const steps = Math.round((-event.translationY / 100) * 20) * 5;
      const raw = dragStartLevel.value + steps;
      const next = Math.round(Math.max(0, Math.min(100, raw)));
      if (next !== lastStep.value) {
        lastStep.value = next;
        runOnJS(emitLevel)(next);
      }
    })
    .onFinalize(() => {
      isDragging.value = false;
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(isDragging.value ? 1.08 : 1, { damping: 18, stiffness: 260 }) }],
  }));

  return (
    <View style={{ width: 96, alignItems: 'center', marginBottom: 20 }}>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={animatedStyle}>
          <TouchableOpacity
            disabled={!onChange}
            delayPressIn={60}
            onPress={() => {
              if (suppressNextPress.value) {
                suppressNextPress.value = false;
                return;
              }
              onChange?.(level >= 100 ? 0 : Math.min(100, (Math.floor(level / 25) + 1) * 25));
            }}
            accessibilityRole={onChange ? 'adjustable' : 'image'}
            accessibilityLabel={label}
            accessibilityValue={{ min: 0, max: 100, now: level, text: `${level}%` }}
            accessibilityHint={onChange ? t('OfficialBottle.hint') : undefined}
            accessibilityActions={onChange ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
            onAccessibilityAction={(event) => onChange?.(bottleLevel(level + (event.nativeEvent.actionName === 'increment' ? 5 : -5)))}
          >
            <Svg width={72} height={108} viewBox="-3 -3 106 156">
              <Defs><ClipPath id={maskId}><Path d={SHAPE} /></ClipPath></Defs>
              <Path d={SHAPE} fill="#a1a1aa" fillOpacity={0.1} />
              <G clipPath={`url(#${maskId})`}>
                <Rect x={0} y={150 - level * 1.5} width={100} height={level * 1.5} fill={color} fillOpacity={0.9} />
              </G>
              <Path d={SHAPE} stroke="#a1a1aa" strokeWidth={3} fill="none" />
              <Path d="M15 110 C15 95 25 80 35 65" stroke="white" strokeOpacity={0.5} strokeWidth={4} strokeLinecap="round" fill="none" />
            </Svg>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
      <Text style={textStyle} className="text-foreground text-sm text-center mt-2">{label}</Text>
      <Text style={textStyle} className="text-muted-foreground text-xs mt-1">{level}{t("%")}</Text>
      {onChange && (
        <View className="flex-row mt-1">
          {([-5, 5] as const).map((delta) => (
            <TouchableOpacity key={delta} onPress={() => onChange(bottleLevel(level + delta))}
              accessibilityRole="button" accessibilityLabel={t(delta > 0 ? 'OfficialBottle.increase' : 'OfficialBottle.decrease', { label })}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={textStyle} className="text-foreground text-lg">{delta > 0 ? '+' : '−'}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

export default function PreferenceBottleGrid({ sections, answers, color, onChange, textColor, localizeLabels = false }: {
  sections: BottleSection[];
  answers: Record<string, number>;
  color: string;
  onChange?: (label: string, level: number) => void;
  textColor?: string;
  localizeLabels?: boolean;
}) {
  const { t } = useLanguage();
  const textStyle = resolveBottleTextStyle(textColor);
  return <View>
    {sections.map((section, index) => (
      <View key={index} className="mb-6">
        <Text style={textStyle} className="text-foreground text-lg font-bold mb-4">{localizeLabels ? bottleText(t, section.section_name) : section.section_name}</Text>
        <View className="flex-row flex-wrap justify-center">
          {section.labels.map((label) => <PreferenceBottle key={label} label={localizeLabels ? bottleText(t, label) : label}
            level={bottleLevel(answers[label])} color={color} textColor={textColor}
            onChange={onChange ? (level) => onChange(label, level) : undefined} />)}
        </View>
      </View>
    ))}
  </View>;
}
