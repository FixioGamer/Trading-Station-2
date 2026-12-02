/* Intervalles du graphique : à garder identiques à INTERVALS dans server.mjs */

export type Period =
  | '1min'
  | '5min'
  | '10min'
  | '15min'
  | '30min'
  | '1h'
  | '2h'
  | '4h'
  | '1day'
  | '1week'
  | '1month';

export const PERIODS: { value: Period; label: string }[] = [
  { value: '1min', label: '1 min' },
  { value: '5min', label: '5 min' },
  { value: '10min', label: '10 min' },
  { value: '15min', label: '15 min' },
  { value: '30min', label: '30 min' },
  { value: '1h', label: '1 h' },
  { value: '2h', label: '2 h' },
  { value: '4h', label: '4 h' },
  { value: '1day', label: 'Jour' },
  { value: '1week', label: 'Semaine' },
  { value: '1month', label: 'Mois' },
];

export const INTRADAY: Period[] = ['1min', '5min', '10min', '15min', '30min', '1h', '2h', '4h'];

/** Nombre de bougies visibles à l'ouverture du graphique. */
export const INITIAL_VISIBLE: Record<Period, number> = {
  '1min': 120,
  '5min': 120,
  '10min': 120,
  '15min': 120,
  '30min': 110,
  '1h': 110,
  '2h': 100,
  '4h': 100,
  '1day': 120,
  '1week': 104,
  '1month': 60,
};
