import { api } from './client';
import { offlineWrite, type Queued } from '../offline/write';

export type Stats = {
  currentStreak: number;
  longestStreak: number;
  totalCheckIns: number;
  totalHours: number;
  weeklyGoal: number;
  weeklyProgress: number;
  checkedInToday: boolean;
  /** segunda → domingo */
  weekDays: boolean[];
  /** semanas distintas com ao menos um treino */
  activeWeeks: number;
  /** carga de treino: minutos nesta semana e na semana passada */
  weeklyMinutes: number;
  lastWeekMinutes: number;
  /** calorias estimadas na semana (null se não houver peso cadastrado) */
  weeklyCalories: number | null;
};

/** Data local do aparelho em YYYY-MM-DD (sem efeitos de fuso do servidor). */
export function todayLocalDate(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export async function getStats(): Promise<Stats> {
  const { data } = await api.get<Stats>('/users/me/stats');
  return data;
}

export type CheckInSubmission = { submission: string; direction: 'HIT' | 'CONCEDED'; count: number };

export type Visibility = 'PUBLIC' | 'PRIVATE';

export type CreateCheckInPayload = {
  date: string;
  sessionType?: string;
  durationMinutes?: number;
  /** Headline shown on the feed card (up to 80 characters). */
  title?: string;
  /** The description (up to 2000 characters). */
  notes?: string;
  /** PUBLIC shares the session to the global Comunidade feed; PRIVATE keeps it to the user. */
  visibility?: Visibility;
  /** Storage key of an uploaded training photo (from uploadMedia). */
  photoKey?: string;
  submissions?: CheckInSubmission[];
  /** The app's own id: resending the same check-in never records it twice. */
  clientId?: string;
};

/**
 * Detailed check-in (session type, duration, submissions landed/conceded, notes).
 * Resolves to the rating it earned (0 on a repeat day, a late log, or an older server).
 */
/** Logs a session; returns the rating it earned and the new check-in's id. */
export async function createCheckIn(payload: CreateCheckInPayload): Promise<{ points: number; id: number | null }> {
  const { data } = await api.post<{ id?: number; pointsEarned?: number }>('/checkins', payload);
  return {
    points: typeof data?.pointsEarned === 'number' ? data.pointsEarned : 0,
    id: typeof data?.id === 'number' ? data.id : null,
  };
}

/** One logged session, as the training history lists it. */
export type CheckInEntry = {
  id: number;
  date: string;
  sessionType: string | null;
  durationMinutes: number | null;
  title?: string | null;
  notes: string | null;
  /** PUBLIC or PRIVATE (absent from older servers). */
  visibility?: Visibility;
};

export type UpdateCheckInPayload = {
  date: string;
  sessionType?: string;
  durationMinutes?: number;
  title?: string;
  notes?: string;
  visibility?: Visibility;
};

/** Fixes a logged training (online only: the streak and rating are recalculated). */
export async function updateCheckIn(id: number, payload: UpdateCheckInPayload): Promise<CheckInEntry> {
  const { data } = await api.put<CheckInEntry>(`/checkins/${id}`, payload);
  return data;
}

/** Deletes a logged training, its likes, comments and submissions. */
export async function deleteCheckIn(id: number): Promise<void> {
  await api.delete(`/checkins/${id}`);
}

/** Sessions between two local dates (inclusive), oldest first. */
export async function listCheckIns(from: string, to: string): Promise<CheckInEntry[]> {
  const { data } = await api.get<CheckInEntry[]>('/checkins', { params: { from, to } });
  return data;
}

/** Training days per week to aim for (1-7). Queued when offline. */
export async function setWeeklyGoal(weeklyGoal: number): Promise<{ weeklyGoal: number } | Queued> {
  return offlineWrite<{ weeklyGoal: number }>({
    method: 'put',
    url: '/users/me/weekly-goal',
    data: { weeklyGoal },
    label: 'offline.label.weeklyGoal',
    invalidate: [['stats']],
  });
}
