/* Intervalles du graphique : 19 créneaux, du 1 minute au trimestre.
   Le serveur (INTERVALS dans server.mjs) accepte exactement ces clés. */

export type Period =
  | '1min' | '2min' | '3min' | '5min' | '10min' | '15min' | '20min' | '30min' | '45min'
  | '1h' | '2h' | '3h' | '4h' | '6h' | '12h'
  | '1day' | '1week' | '1month' | '3month';

export const PERIODS: { value: Period; label: string }[] = [
  { value: '1min', label: '1 min' },
  { value: '5min', label: '5 min' },
  { value: '15min', label: '15 min' },
  { value: '30min', label: '30 min' },
  { value: '1h', label: '1 h' },
  { value: '4h', label: '4 h' },
  { value: '1day', label: 'Jour' },
  { value: '1week', label: 'Semaine' },
  { value: '1month', label: 'Mois' },
];

/* Les autres créneaux, dans une liste déroulante à côté. */
export const MORE_PERIODS: { value: Period; label: string }[] = [
  { value: '2min', label: '2 min' },
  { value: '3min', label: '3 min' },
  { value: '10min', label: '10 min' },
  { value: '20min', label: '20 min' },
  { value: '45min', label: '45 min' },
  { value: '2h', label: '2 h' },
  { value: '3h', label: '3 h' },
  { value: '6h', label: '6 h' },
  { value: '12h', label: '12 h' },
  { value: '3month', label: 'Trimestre' },
];

export const INTRADAY: Period[] = [
  '1min', '2min', '3min', '5min', '10min', '15min', '20min', '30min', '45min',
  '1h', '2h', '3h', '4h', '6h', '12h',
];

/* Nombre de bougies visibles à l'ouverture du graphique : une fenêtre de temps cohérente
   pour chaque intervalle (≈ 2 h en 1 min, ≈ 2 jours en 5 min, ≈ 6 mois en jour…). */
export const INITIAL_VISIBLE: Record<Period, number> = {
  '1min': 120,
  '2min': 150,
  '3min': 150,
  '5min': 156,
  '10min': 135,
  '15min': 130,
  '20min': 130,
  '30min': 130,
  '45min': 120,
  '1h': 130,
  '2h': 120,
  '3h': 110,
  '4h': 120,
  '6h': 100,
  '12h': 100,
  '1day': 130,
  '1week': 104,
  '1month': 84,
  '3month': 60,
};
