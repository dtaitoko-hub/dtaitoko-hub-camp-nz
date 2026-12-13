import { useState } from 'react';
import type { AwningGoal } from '../../shared/wheretogo';
import { load, save } from './store';
import { addDays, todayNZ } from './useWeather';

type GoalChoice = AwningGoal | 'auto';
const GOAL_KEY = 'awningGoal';

/** Shade, sun, or let the forecast temperature decide. Kept on this phone. */
export function useAwningGoal(): [GoalChoice, (g: GoalChoice) => void] {
  const [goal, setGoal] = useState<GoalChoice>(() => load<GoalChoice>(GOAL_KEY, 'auto'));
  return [goal, (g) => { setGoal(g); save(GOAL_KEY, g); }];
}

export function dayName(date: string): string {
  const today = todayNZ();
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-NZ', { timeZone: 'UTC', weekday: 'long' });
}

