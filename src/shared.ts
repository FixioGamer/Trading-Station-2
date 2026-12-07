import {
  ColorType,
  type ChartOptions,
  type DeepPartial,
  type HistogramData,
  type IChartApi,
  type LineData,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts';

/* =========================================================
   TYPES
   ========================================================= */

export type Tab = 'marches' | 'graphique' | 'portefeuille' | 'ordres';
export type Period = '5min' | '15min' | '1h' | '1day' | '1week' | '1month';
export type Side = 'ACHAT' | 'VENTE';
export type OrderType = 'MARCHÉ' | 'LIMITE' | 'STOP' | 'STOP-LIMITE';
export type OrderStatus = 'EN ATTENTE' | 'EXÉCUTÉ' | 'REJETÉ' | 'ANNULÉ';
export type LevelType = 'SUPPORT' | 'RÉSISTANCE';
export type SortKey = 'symbol' | 'name' | 'price' | 'change' | 'volume';

export type Asset = { symbol: string; name: string; sector: string };

export type Candle = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type ApiCandle = {
  time?: string | number;
  timestamp?: string | number;
  t?: string | number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  o?: number;
  h?: number;
  l?: number;
  c?: number;
  v?: number;
};

export type QuoteSnapshot = {
  last: number;
  changePct: number | null;
  open: number;
  high: number;
  low: number;
  previousClose: number | null;
  volume: number;
  updatedAt: string;
  fetchedAt: number;
};

/** quantity > 0 : position longue, quantity < 0 : position vendeuse (short). */
export type Position = {
  symbol: string;
  name: string;
  quantity: number;
  averagePriceUSD: number;
  averagePriceEUR: number;
  lastPriceUSD: number;
  marginEUR: number;
  leverage: number;
  openedAt: number;
  financedAt: number;
  stopLoss?: number;
  takeProfit?: number;
  /** Stop suiveur, en % : le stop suit le plus haut (long) ou le plus bas (short). */
  trailingPct?: number;
  extremePrice?: number;
};

export type Order = {
  id: number;
  symbol: string;
  name: string;
  side: Side;
  type: OrderType;
  quantity: number;
  leverage: number;
  triggerPrice?: number;
  limitPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  trailingPct?: number;
  stopTriggered: boolean;
  executionPrice?: number;
  feeEUR?: number;
  status: OrderStatus;
  note?: string;
  createdAt: string;
};

export type ClosedTrade = {
  id: number;
  symbol: string;
  name: string;
  direction: 'LONG' | 'SHORT';
  quantity: number;
  entryUSD: number;
  exitUSD: number;
  pnlEUR: number;
  feesEUR: number;
  openedAt: number;
  closedAt: number;
  reason: string;
};

export type Portfolio = {
  cashEUR: number;
  realizedPnL: number;
  feesPaidEUR: number;
  positions: Position[];
  orders: Order[];
  trades: ClosedTrade[];
};

export type PriceLevel = { id: number; type: LevelType; price: number };
export type EquityPoint = { t: number; v: number };
export type Settings = { afterHours: boolean };

export type Notice = { kind: 'info' | 'success' | 'error'; text: string };
export type Toast = Notice & { id: number };
export type ServerNotice = Notice & { id: number; t: number };

export type Session = { pseudo: string; pin: string };

export type AccountState = {
  pseudo: string;
  createdAt: number;
  pinProtected: boolean;
  portfolio: Portfolio;
  favorites: string[];
  levels: Record<string, PriceLevel[]>;
  usdEur: string;
  settings: Settings;
  equity: EquityPoint[];
  notices: ServerNotice[];
  serverTime: number;
  market: { open: boolean; label: string };
  mode: 'delayed' | 'hybrid' | 'iex' | 'realtime';
  delayMinutes: number;
};

export type LinePoint = LineData<Time> | WhitespaceData<Time>;
export type HistPoint = HistogramData<Time> | WhitespaceData<Time>;

/* =========================================================
   INSTRUMENTS
   ========================================================= */

const RAW_ASSETS: [string, string, string][] = [
  ['AAPL', 'Apple', 'Technologie'],
  ['MSFT', 'Microsoft', 'Technologie'],
  ['NVDA', 'NVIDIA', 'Semi-conducteurs'],
  ['AMZN', 'Amazon', 'Distribution'],
  ['GOOGL', 'Alphabet', 'Technologie'],
  ['META', 'Meta Platforms', 'Technologie'],
  ['TSLA', 'Tesla', 'Automobile'],
  ['AVGO', 'Broadcom', 'Semi-conducteurs'],
  ['AMD', 'AMD', 'Semi-conducteurs'],
  ['NFLX', 'Netflix', 'Médias'],
  ['ORCL', 'Oracle', 'Technologie'],
  ['CRM', 'Salesforce', 'Technologie'],
  ['ADBE', 'Adobe', 'Technologie'],
  ['INTC', 'Intel', 'Semi-conducteurs'],
  ['QCOM', 'Qualcomm', 'Semi-conducteurs'],
  ['CSCO', 'Cisco', 'Technologie'],
  ['IBM', 'IBM', 'Technologie'],
  ['NOW', 'ServiceNow', 'Technologie'],
  ['PLTR', 'Palantir', 'Technologie'],
  ['PANW', 'Palo Alto Networks', 'Technologie'],
  ['CRWD', 'CrowdStrike', 'Technologie'],
  ['UBER', 'Uber', 'Mobilité'],
  ['ABNB', 'Airbnb', 'Voyages'],
  ['BKNG', 'Booking Holdings', 'Voyages'],
  ['DIS', 'Disney', 'Médias'],
  ['KO', 'Coca-Cola', 'Consommation'],
  ['PEP', 'PepsiCo', 'Consommation'],
  ['MCD', "McDonald's", 'Consommation'],
  ['WMT', 'Walmart', 'Distribution'],
  ['COST', 'Costco', 'Distribution'],
  ['NKE', 'Nike', 'Consommation'],
  ['PG', 'Procter & Gamble', 'Consommation'],
  ['SBUX', 'Starbucks', 'Consommation'],
  ['JPM', 'JPMorgan Chase', 'Finance'],
  ['BAC', 'Bank of America', 'Finance'],
  ['GS', 'Goldman Sachs', 'Finance'],
  ['MS', 'Morgan Stanley', 'Finance'],
  ['V', 'Visa', 'Finance'],
  ['MA', 'Mastercard', 'Finance'],
  ['AXP', 'American Express', 'Finance'],
  ['BLK', 'BlackRock', 'Finance'],
  ['SCHW', 'Charles Schwab', 'Finance'],
  ['XOM', 'Exxon Mobil', 'Énergie'],
  ['CVX', 'Chevron', 'Énergie'],
  ['COP', 'ConocoPhillips', 'Énergie'],
  ['SLB', 'SLB', 'Énergie'],
  ['LLY', 'Eli Lilly', 'Santé'],
  ['JNJ', 'Johnson & Johnson', 'Santé'],
  ['ABBV', 'AbbVie', 'Santé'],
  ['MRK', 'Merck', 'Santé'],
  ['PFE', 'Pfizer', 'Santé'],
  ['UNH', 'UnitedHealth', 'Santé'],
  ['AMGN', 'Amgen', 'Santé'],
  ['ISRG', 'Intuitive Surgical', 'Santé'],
  ['CAT', 'Caterpillar', 'Industrie'],
  ['DE', 'Deere', 'Industrie'],
  ['BA', 'Boeing', 'Industrie'],
  ['GE', 'GE Aerospace', 'Industrie'],
  ['HON', 'Honeywell', 'Industrie'],
  ['UPS', 'UPS', 'Industrie'],
  ['RTX', 'RTX Corporation', 'Industrie'],
  ['LMT', 'Lockheed Martin', 'Industrie'],
  ['F', 'Ford', 'Automobile'],
  ['GM', 'General Motors', 'Automobile'],
  ['T', 'AT&T', 'Télécommunications'],
  ['VZ', 'Verizon', 'Télécommunications'],
  ['CMCSA', 'Comcast', 'Médias'],
  ['SPOT', 'Spotify', 'Médias'],
  ['SPY', 'ETF S&P 500 (SPY)', 'Indices / ETF'],
  ['QQQ', 'ETF Nasdaq 100 (QQQ)', 'Indices / ETF'],
  ['DIA', 'ETF Dow Jones (DIA)', 'Indices / ETF'],
  ['IWM', 'ETF Russell 2000 (IWM)', 'Indices / ETF'],
  ['VTI', 'ETF marché américain', 'Indices / ETF'],
  ['GLD', 'ETF Or', 'Matières premières'],
  ['TLT', 'ETF obligations', 'Obligations'],
  ['XLF', 'ETF Finance', 'Indices / ETF'],
  ['XLK', 'ETF Technologie', 'Indices / ETF'],
  ['XLE', 'ETF Énergie', 'Indices / ETF'],
  ['XLV', 'ETF Santé', 'Indices / ETF'],
  ['SMH', 'ETF Semi-conducteurs', 'Indices / ETF'],
  ['SOXX', 'ETF Semi-conducteurs', 'Indices / ETF'],
  ['ARKK', 'ETF Innovation', 'Indices / ETF'],
  ['VNQ', 'ETF immobilier', 'Indices / ETF'],
  ['USO', 'ETF pétrole', 'Matières premières'],
  ['EEM', 'ETF marchés émergents', 'Indices / ETF'],
  ['EFA', 'ETF marchés développés', 'Indices / ETF'],
  ['ACN', 'Accenture', 'Technologie'],
  ['INTU', 'Intuit', 'Technologie'],
  ['SNPS', 'Synopsys', 'Technologie'],
  ['CDNS', 'Cadence Design', 'Technologie'],
  ['ADSK', 'Autodesk', 'Technologie'],
  ['FTNT', 'Fortinet', 'Technologie'],
  ['WDAY', 'Workday', 'Technologie'],
  ['TEAM', 'Atlassian', 'Technologie'],
  ['DDOG', 'Datadog', 'Technologie'],
  ['SNOW', 'Snowflake', 'Technologie'],
  ['NET', 'Cloudflare', 'Technologie'],
  ['ZS', 'Zscaler', 'Technologie'],
  ['MDB', 'MongoDB', 'Technologie'],
  ['HUBS', 'HubSpot', 'Technologie'],
  ['SHOP', 'Shopify', 'Technologie'],
  ['TWLO', 'Twilio', 'Technologie'],
  ['OKTA', 'Okta', 'Technologie'],
  ['DOCU', 'DocuSign', 'Technologie'],
  ['ZM', 'Zoom', 'Technologie'],
  ['PINS', 'Pinterest', 'Technologie'],
  ['SNAP', 'Snap', 'Technologie'],
  ['RBLX', 'Roblox', 'Technologie'],
  ['U', 'Unity Software', 'Technologie'],
  ['APP', 'AppLovin', 'Technologie'],
  ['TTD', 'The Trade Desk', 'Technologie'],
  ['PAYC', 'Paycom', 'Technologie'],
  ['ANSS', 'Ansys', 'Technologie'],
  ['TYL', 'Tyler Technologies', 'Technologie'],
  ['FICO', 'Fair Isaac', 'Technologie'],
  ['GDDY', 'GoDaddy', 'Technologie'],
  ['GEN', 'Gen Digital', 'Technologie'],
  ['AKAM', 'Akamai', 'Technologie'],
  ['FFIV', 'F5', 'Technologie'],
  ['NTAP', 'NetApp', 'Technologie'],
  ['HPQ', 'HP Inc', 'Technologie'],
  ['HPE', 'Hewlett Packard Enterprise', 'Technologie'],
  ['DELL', 'Dell Technologies', 'Technologie'],
  ['SMCI', 'Super Micro Computer', 'Technologie'],
  ['ANET', 'Arista Networks', 'Technologie'],
  ['JNPR', 'Juniper Networks', 'Technologie'],
  ['MSI', 'Motorola Solutions', 'Technologie'],
  ['GLW', 'Corning', 'Technologie'],
  ['APH', 'Amphenol', 'Technologie'],
  ['TEL', 'TE Connectivity', 'Technologie'],
  ['KEYS', 'Keysight', 'Technologie'],
  ['ZBRA', 'Zebra', 'Technologie'],
  ['TDY', 'Teledyne', 'Technologie'],
  ['CTSH', 'Cognizant', 'Technologie'],
  ['EPAM', 'EPAM Systems', 'Technologie'],
  ['IT', 'Gartner', 'Technologie'],
  ['PTC', 'PTC', 'Technologie'],
  ['CRWV', 'CoreWeave', 'Technologie'],
  ['IONQ', 'IonQ', 'Technologie'],
  ['RGTI', 'Rigetti Computing', 'Technologie'],
  ['QBTS', 'D-Wave Quantum', 'Technologie'],
  ['QUBT', 'Quantum Computing Inc', 'Technologie'],
  ['ARQQ', 'Arqit Quantum', 'Technologie'],
  ['SOUN', 'SoundHound AI', 'Technologie'],
  ['AI', 'C3.ai', 'Technologie'],
  ['PATH', 'UiPath', 'Technologie'],
  ['BBAI', 'BigBear.ai', 'Technologie'],
  ['S', 'SentinelOne', 'Technologie'],
  ['CYBR', 'CyberArk', 'Technologie'],
  ['GTLB', 'GitLab', 'Technologie'],
  ['ESTC', 'Elastic', 'Technologie'],
  ['CFLT', 'Confluent', 'Technologie'],
  ['DT', 'Dynatrace', 'Technologie'],
  ['MANH', 'Manhattan Associates', 'Technologie'],
  ['NICE', 'NICE Ltd', 'Technologie'],
  ['GRAB', 'Grab Holdings', 'Technologie'],
  ['SE', 'Sea Limited', 'Technologie'],
  ['BABA', 'Alibaba', 'Technologie'],
  ['PDD', 'PDD Holdings', 'Technologie'],
  ['JD', 'JD.com', 'Technologie'],
  ['BIDU', 'Baidu', 'Technologie'],
  ['NIO', 'NIO', 'Technologie'],
  ['TME', 'Tencent Music', 'Technologie'],
  ['SONY', 'Sony', 'Technologie'],
  ['TSM', 'TSMC', 'Technologie'],
  ['ASML', 'ASML', 'Technologie'],
  ['SAP', 'SAP', 'Technologie'],
  ['ARM', 'Arm Holdings', 'Technologie'],
  ['TXN', 'Texas Instruments', 'Semi-conducteurs'],
  ['AMAT', 'Applied Materials', 'Semi-conducteurs'],
  ['LRCX', 'Lam Research', 'Semi-conducteurs'],
  ['KLAC', 'KLA', 'Semi-conducteurs'],
  ['MU', 'Micron', 'Semi-conducteurs'],
  ['ADI', 'Analog Devices', 'Semi-conducteurs'],
  ['MRVL', 'Marvell', 'Semi-conducteurs'],
  ['NXPI', 'NXP Semiconductors', 'Semi-conducteurs'],
  ['ON', 'ON Semiconductor', 'Semi-conducteurs'],
  ['MCHP', 'Microchip', 'Semi-conducteurs'],
  ['MPWR', 'Monolithic Power', 'Semi-conducteurs'],
  ['SWKS', 'Skyworks', 'Semi-conducteurs'],
  ['QRVO', 'Qorvo', 'Semi-conducteurs'],
  ['TER', 'Teradyne', 'Semi-conducteurs'],
  ['WDC', 'Western Digital', 'Semi-conducteurs'],
  ['STX', 'Seagate', 'Semi-conducteurs'],
  ['GFS', 'GlobalFoundries', 'Semi-conducteurs'],
  ['COHR', 'Coherent', 'Semi-conducteurs'],
  ['LSCC', 'Lattice Semiconductor', 'Semi-conducteurs'],
  ['ENTG', 'Entegris', 'Semi-conducteurs'],
  ['ALAB', 'Astera Labs', 'Semi-conducteurs'],
  ['CRDO', 'Credo Technology', 'Semi-conducteurs'],
  ['RMBS', 'Rambus', 'Semi-conducteurs'],
  ['WOLF', 'Wolfspeed', 'Semi-conducteurs'],
  ['INDI', 'indie Semiconductor', 'Semi-conducteurs'],
  ['ASX', 'ASE Technology', 'Semi-conducteurs'],
  ['UMC', 'United Microelectronics', 'Semi-conducteurs'],
  ['WFC', 'Wells Fargo', 'Finance'],
  ['C', 'Citigroup', 'Finance'],
  ['USB', 'U.S. Bancorp', 'Finance'],
  ['PNC', 'PNC Financial', 'Finance'],
  ['TFC', 'Truist', 'Finance'],
  ['COF', 'Capital One', 'Finance'],
  ['BK', 'BNY Mellon', 'Finance'],
  ['STT', 'State Street', 'Finance'],
  ['NTRS', 'Northern Trust', 'Finance'],
  ['FITB', 'Fifth Third', 'Finance'],
  ['KEY', 'KeyCorp', 'Finance'],
  ['RF', 'Regions Financial', 'Finance'],
  ['HBAN', 'Huntington Bancshares', 'Finance'],
  ['CFG', 'Citizens Financial', 'Finance'],
  ['MTB', 'M&T Bank', 'Finance'],
  ['SPGI', 'S&P Global', 'Finance'],
  ['MCO', 'Moody’s', 'Finance'],
  ['ICE', 'Intercontinental Exchange', 'Finance'],
  ['CME', 'CME Group', 'Finance'],
  ['NDAQ', 'Nasdaq Inc', 'Finance'],
  ['CBOE', 'Cboe', 'Finance'],
  ['MSCI', 'MSCI', 'Finance'],
  ['BX', 'Blackstone', 'Finance'],
  ['KKR', 'KKR', 'Finance'],
  ['APO', 'Apollo Global', 'Finance'],
  ['ARES', 'Ares Management', 'Finance'],
  ['CG', 'Carlyle', 'Finance'],
  ['TROW', 'T. Rowe Price', 'Finance'],
  ['BEN', 'Franklin Resources', 'Finance'],
  ['IVZ', 'Invesco', 'Finance'],
  ['AMP', 'Ameriprise', 'Finance'],
  ['RJF', 'Raymond James', 'Finance'],
  ['LPLA', 'LPL Financial', 'Finance'],
  ['HOOD', 'Robinhood', 'Finance'],
  ['COIN', 'Coinbase', 'Finance'],
  ['SOFI', 'SoFi', 'Finance'],
  ['AFRM', 'Affirm', 'Finance'],
  ['UPST', 'Upstart', 'Finance'],
  ['PYPL', 'PayPal', 'Finance'],
  ['XYZ', 'Block', 'Finance'],
  ['FI', 'Fiserv', 'Finance'],
  ['FIS', 'Fidelity National Information', 'Finance'],
  ['GPN', 'Global Payments', 'Finance'],
  ['TOST', 'Toast', 'Finance'],
  ['MET', 'MetLife', 'Finance'],
  ['PRU', 'Prudential', 'Finance'],
  ['AFL', 'Aflac', 'Finance'],
  ['AIG', 'AIG', 'Finance'],
  ['ALL', 'Allstate', 'Finance'],
  ['TRV', 'Travelers', 'Finance'],
  ['PGR', 'Progressive', 'Finance'],
  ['CB', 'Chubb', 'Finance'],
  ['HIG', 'Hartford', 'Finance'],
  ['CINF', 'Cincinnati Financial', 'Finance'],
  ['MMC', 'Marsh McLennan', 'Finance'],
  ['AON', 'Aon', 'Finance'],
  ['AJG', 'Arthur J. Gallagher', 'Finance'],
  ['BRO', 'Brown & Brown', 'Finance'],
  ['BRK.B', 'Berkshire Hathaway', 'Finance'],
  ['MSTR', 'Strategy', 'Finance'],
  ['CBRE', 'CBRE Group', 'Finance'],
  ['TMO', 'Thermo Fisher', 'Santé'],
  ['DHR', 'Danaher', 'Santé'],
  ['ABT', 'Abbott', 'Santé'],
  ['MDT', 'Medtronic', 'Santé'],
  ['SYK', 'Stryker', 'Santé'],
  ['BSX', 'Boston Scientific', 'Santé'],
  ['EW', 'Edwards Lifesciences', 'Santé'],
  ['ZBH', 'Zimmer Biomet', 'Santé'],
  ['BDX', 'Becton Dickinson', 'Santé'],
  ['BAX', 'Baxter', 'Santé'],
  ['IDXX', 'IDEXX', 'Santé'],
  ['IQV', 'IQVIA', 'Santé'],
  ['A', 'Agilent', 'Santé'],
  ['MTD', 'Mettler-Toledo', 'Santé'],
  ['WAT', 'Waters', 'Santé'],
  ['RMD', 'ResMed', 'Santé'],
  ['DXCM', 'Dexcom', 'Santé'],
  ['PODD', 'Insulet', 'Santé'],
  ['ALGN', 'Align Technology', 'Santé'],
  ['HOLX', 'Hologic', 'Santé'],
  ['GEHC', 'GE HealthCare', 'Santé'],
  ['VRTX', 'Vertex', 'Santé'],
  ['REGN', 'Regeneron', 'Santé'],
  ['GILD', 'Gilead', 'Santé'],
  ['BIIB', 'Biogen', 'Santé'],
  ['MRNA', 'Moderna', 'Santé'],
  ['BMY', 'Bristol-Myers Squibb', 'Santé'],
  ['ZTS', 'Zoetis', 'Santé'],
  ['CVS', 'CVS Health', 'Santé'],
  ['CI', 'Cigna', 'Santé'],
  ['ELV', 'Elevance Health', 'Santé'],
  ['HUM', 'Humana', 'Santé'],
  ['CNC', 'Centene', 'Santé'],
  ['MCK', 'McKesson', 'Santé'],
  ['COR', 'Cencora', 'Santé'],
  ['CAH', 'Cardinal Health', 'Santé'],
  ['HCA', 'HCA Healthcare', 'Santé'],
  ['LH', 'Labcorp', 'Santé'],
  ['DGX', 'Quest Diagnostics', 'Santé'],
  ['TEM', 'Tempus AI', 'Santé'],
  ['HIMS', 'Hims & Hers', 'Santé'],
  ['NVO', 'Novo Nordisk', 'Santé'],
  ['AZN', 'AstraZeneca', 'Santé'],
  ['NVS', 'Novartis', 'Santé'],
  ['SNY', 'Sanofi', 'Santé'],
  ['GSK', 'GSK', 'Santé'],
  ['TAK', 'Takeda', 'Santé'],
  ['ILMN', 'Illumina', 'Santé'],
  ['INCY', 'Incyte', 'Santé'],
  ['ALNY', 'Alnylam', 'Santé'],
  ['BNTX', 'BioNTech', 'Santé'],
  ['SRPT', 'Sarepta', 'Santé'],
  ['NBIX', 'Neurocrine', 'Santé'],
  ['EXAS', 'Exact Sciences', 'Santé'],
  ['VTRS', 'Viatris', 'Santé'],
  ['TEVA', 'Teva', 'Santé'],
  ['HD', 'Home Depot', 'Consommation'],
  ['LOW', 'Lowe’s', 'Consommation'],
  ['TGT', 'Target', 'Consommation'],
  ['DG', 'Dollar General', 'Consommation'],
  ['DLTR', 'Dollar Tree', 'Consommation'],
  ['ROST', 'Ross Stores', 'Consommation'],
  ['TJX', 'TJX Companies', 'Consommation'],
  ['BBY', 'Best Buy', 'Consommation'],
  ['ULTA', 'Ulta Beauty', 'Consommation'],
  ['LULU', 'Lululemon', 'Consommation'],
  ['DECK', 'Deckers', 'Consommation'],
  ['TPR', 'Tapestry', 'Consommation'],
  ['RL', 'Ralph Lauren', 'Consommation'],
  ['EL', 'Estée Lauder', 'Consommation'],
  ['CL', 'Colgate-Palmolive', 'Consommation'],
  ['KMB', 'Kimberly-Clark', 'Consommation'],
  ['CHD', 'Church & Dwight', 'Consommation'],
  ['CLX', 'Clorox', 'Consommation'],
  ['GIS', 'General Mills', 'Consommation'],
  ['K', 'Kellanova', 'Consommation'],
  ['KHC', 'Kraft Heinz', 'Consommation'],
  ['HSY', 'Hershey', 'Consommation'],
  ['MDLZ', 'Mondelez', 'Consommation'],
  ['MKC', 'McCormick', 'Consommation'],
  ['CPB', 'Campbell’s', 'Consommation'],
  ['SJM', 'J.M. Smucker', 'Consommation'],
  ['HRL', 'Hormel', 'Consommation'],
  ['TSN', 'Tyson Foods', 'Consommation'],
  ['ADM', 'Archer-Daniels-Midland', 'Consommation'],
  ['BG', 'Bunge', 'Consommation'],
  ['KDP', 'Keurig Dr Pepper', 'Consommation'],
  ['MNST', 'Monster Beverage', 'Consommation'],
  ['STZ', 'Constellation Brands', 'Consommation'],
  ['TAP', 'Molson Coors', 'Consommation'],
  ['BF.B', 'Brown-Forman', 'Consommation'],
  ['PM', 'Philip Morris', 'Consommation'],
  ['MO', 'Altria', 'Consommation'],
  ['KR', 'Kroger', 'Consommation'],
  ['SYY', 'Sysco', 'Consommation'],
  ['TSCO', 'Tractor Supply', 'Consommation'],
  ['ORLY', 'O’Reilly Automotive', 'Consommation'],
  ['AZO', 'AutoZone', 'Consommation'],
  ['AAP', 'Advance Auto Parts', 'Consommation'],
  ['GPC', 'Genuine Parts', 'Consommation'],
  ['POOL', 'Pool Corp', 'Consommation'],
  ['YUM', 'Yum! Brands', 'Consommation'],
  ['CMG', 'Chipotle', 'Consommation'],
  ['DPZ', 'Domino’s', 'Consommation'],
  ['DRI', 'Darden', 'Consommation'],
  ['QSR', 'Restaurant Brands', 'Consommation'],
  ['WING', 'Wingstop', 'Consommation'],
  ['DASH', 'DoorDash', 'Consommation'],
  ['ETSY', 'Etsy', 'Consommation'],
  ['EBAY', 'eBay', 'Consommation'],
  ['W', 'Wayfair', 'Consommation'],
  ['CHWY', 'Chewy', 'Consommation'],
  ['CVNA', 'Carvana', 'Consommation'],
  ['KMX', 'CarMax', 'Consommation'],
  ['LEN', 'Lennar', 'Consommation'],
  ['DHI', 'D.R. Horton', 'Consommation'],
  ['PHM', 'PulteGroup', 'Consommation'],
  ['NVR', 'NVR', 'Consommation'],
  ['TOL', 'Toll Brothers', 'Consommation'],
  ['MAR', 'Marriott', 'Consommation'],
  ['HLT', 'Hilton', 'Consommation'],
  ['RCL', 'Royal Caribbean', 'Consommation'],
  ['CCL', 'Carnival', 'Consommation'],
  ['NCLH', 'Norwegian Cruise Line', 'Consommation'],
  ['LVS', 'Las Vegas Sands', 'Consommation'],
  ['MGM', 'MGM Resorts', 'Consommation'],
  ['WYNN', 'Wynn Resorts', 'Consommation'],
  ['CZR', 'Caesars', 'Consommation'],
  ['DKNG', 'DraftKings', 'Consommation'],
  ['EXPE', 'Expedia', 'Consommation'],
  ['DAL', 'Delta Air Lines', 'Consommation'],
  ['UAL', 'United Airlines', 'Consommation'],
  ['AAL', 'American Airlines', 'Consommation'],
  ['LUV', 'Southwest Airlines', 'Consommation'],
  ['RIVN', 'Rivian', 'Consommation'],
  ['LCID', 'Lucid', 'Consommation'],
  ['HOG', 'Harley-Davidson', 'Consommation'],
  ['TM', 'Toyota', 'Consommation'],
  ['HMC', 'Honda', 'Consommation'],
  ['STLA', 'Stellantis', 'Consommation'],
  ['RACE', 'Ferrari', 'Consommation'],
  ['APTV', 'Aptiv', 'Consommation'],
  ['BWA', 'BorgWarner', 'Consommation'],
  ['ONON', 'On Holding', 'Consommation'],
  ['CROX', 'Crocs', 'Consommation'],
  ['UAA', 'Under Armour', 'Consommation'],
  ['VFC', 'VF Corp', 'Consommation'],
  ['GPS', 'Gap', 'Consommation'],
  ['M', 'Macy’s', 'Consommation'],
  ['KSS', 'Kohl’s', 'Consommation'],
  ['FIVE', 'Five Below', 'Consommation'],
  ['BURL', 'Burlington', 'Consommation'],
  ['WSM', 'Williams-Sonoma', 'Consommation'],
  ['RH', 'RH', 'Consommation'],
  ['SG', 'Sweetgreen', 'Consommation'],
  ['CAVA', 'Cava', 'Consommation'],
  ['CELH', 'Celsius', 'Consommation'],
  ['BYND', 'Beyond Meat', 'Consommation'],
  ['TTWO', 'Take-Two', 'Consommation'],
  ['EA', 'Electronic Arts', 'Consommation'],
  ['WBD', 'Warner Bros. Discovery', 'Consommation'],
  ['PARA', 'Paramount', 'Consommation'],
  ['FOXA', 'Fox Corp', 'Consommation'],
  ['NWSA', 'News Corp', 'Consommation'],
  ['LYV', 'Live Nation', 'Consommation'],
  ['CHTR', 'Charter', 'Consommation'],
  ['TMUS', 'T-Mobile', 'Consommation'],
  ['LUMN', 'Lumen', 'Consommation'],
  ['MMM', '3M', 'Industrie'],
  ['EMR', 'Emerson', 'Industrie'],
  ['ETN', 'Eaton', 'Industrie'],
  ['ITW', 'Illinois Tool Works', 'Industrie'],
  ['PH', 'Parker-Hannifin', 'Industrie'],
  ['ROK', 'Rockwell Automation', 'Industrie'],
  ['DOV', 'Dover', 'Industrie'],
  ['CMI', 'Cummins', 'Industrie'],
  ['PCAR', 'PACCAR', 'Industrie'],
  ['URI', 'United Rentals', 'Industrie'],
  ['FAST', 'Fastenal', 'Industrie'],
  ['GWW', 'Grainger', 'Industrie'],
  ['CTAS', 'Cintas', 'Industrie'],
  ['PAYX', 'Paychex', 'Industrie'],
  ['ADP', 'ADP', 'Industrie'],
  ['RSG', 'Republic Services', 'Industrie'],
  ['WM', 'Waste Management', 'Industrie'],
  ['CSX', 'CSX', 'Industrie'],
  ['NSC', 'Norfolk Southern', 'Industrie'],
  ['UNP', 'Union Pacific', 'Industrie'],
  ['FDX', 'FedEx', 'Industrie'],
  ['ODFL', 'Old Dominion', 'Industrie'],
  ['JBHT', 'J.B. Hunt', 'Industrie'],
  ['XPO', 'XPO', 'Industrie'],
  ['GD', 'General Dynamics', 'Industrie'],
  ['NOC', 'Northrop Grumman', 'Industrie'],
  ['LHX', 'L3Harris', 'Industrie'],
  ['HII', 'Huntington Ingalls', 'Industrie'],
  ['TDG', 'TransDigm', 'Industrie'],
  ['HWM', 'Howmet', 'Industrie'],
  ['AXON', 'Axon', 'Industrie'],
  ['TXT', 'Textron', 'Industrie'],
  ['BLDR', 'Builders FirstSource', 'Industrie'],
  ['MAS', 'Masco', 'Industrie'],
  ['JCI', 'Johnson Controls', 'Industrie'],
  ['CARR', 'Carrier', 'Industrie'],
  ['TT', 'Trane', 'Industrie'],
  ['OTIS', 'Otis', 'Industrie'],
  ['LII', 'Lennox', 'Industrie'],
  ['VRT', 'Vertiv', 'Industrie'],
  ['PWR', 'Quanta Services', 'Industrie'],
  ['GEV', 'GE Vernova', 'Industrie'],
  ['GNRC', 'Generac', 'Industrie'],
  ['ENPH', 'Enphase', 'Industrie'],
  ['FSLR', 'First Solar', 'Industrie'],
  ['SEDG', 'SolarEdge', 'Industrie'],
  ['PLUG', 'Plug Power', 'Industrie'],
  ['BE', 'Bloom Energy', 'Industrie'],
  ['RKLB', 'Rocket Lab', 'Industrie'],
  ['ASTS', 'AST SpaceMobile', 'Industrie'],
  ['JOBY', 'Joby Aviation', 'Industrie'],
  ['ACHR', 'Archer Aviation', 'Industrie'],
  ['LUNR', 'Intuitive Machines', 'Industrie'],
  ['SPCE', 'Virgin Galactic', 'Industrie'],
  ['OKLO', 'Oklo', 'Industrie'],
  ['SMR', 'NuScale', 'Industrie'],
  ['CCJ', 'Cameco', 'Industrie'],
  ['LEU', 'Centrus Energy', 'Industrie'],
  ['NNE', 'Nano Nuclear', 'Industrie'],
  ['UEC', 'Uranium Energy', 'Industrie'],
  ['BWXT', 'BWX Technologies', 'Industrie'],
  ['EOG', 'EOG Resources', 'Énergie'],
  ['OXY', 'Occidental', 'Énergie'],
  ['PSX', 'Phillips 66', 'Énergie'],
  ['MPC', 'Marathon Petroleum', 'Énergie'],
  ['VLO', 'Valero', 'Énergie'],
  ['HES', 'Hess', 'Énergie'],
  ['DVN', 'Devon Energy', 'Énergie'],
  ['FANG', 'Diamondback', 'Énergie'],
  ['APA', 'APA Corp', 'Énergie'],
  ['HAL', 'Halliburton', 'Énergie'],
  ['BKR', 'Baker Hughes', 'Énergie'],
  ['KMI', 'Kinder Morgan', 'Énergie'],
  ['WMB', 'Williams', 'Énergie'],
  ['OKE', 'ONEOK', 'Énergie'],
  ['ET', 'Energy Transfer', 'Énergie'],
  ['EQT', 'EQT', 'Énergie'],
  ['CTRA', 'Coterra', 'Énergie'],
  ['TRGP', 'Targa', 'Énergie'],
  ['LNG', 'Cheniere', 'Énergie'],
  ['SHEL', 'Shell', 'Énergie'],
  ['BP', 'BP', 'Énergie'],
  ['TTE', 'TotalEnergies', 'Énergie'],
  ['CNQ', 'Canadian Natural', 'Énergie'],
  ['SU', 'Suncor', 'Énergie'],
  ['EC', 'Ecopetrol', 'Énergie'],
  ['PBR', 'Petrobras', 'Énergie'],
  ['LIN', 'Linde', 'Matériaux'],
  ['APD', 'Air Products', 'Matériaux'],
  ['SHW', 'Sherwin-Williams', 'Matériaux'],
  ['ECL', 'Ecolab', 'Matériaux'],
  ['DD', 'DuPont', 'Matériaux'],
  ['DOW', 'Dow', 'Matériaux'],
  ['LYB', 'LyondellBasell', 'Matériaux'],
  ['PPG', 'PPG', 'Matériaux'],
  ['NUE', 'Nucor', 'Matériaux'],
  ['STLD', 'Steel Dynamics', 'Matériaux'],
  ['FCX', 'Freeport-McMoRan', 'Matériaux'],
  ['NEM', 'Newmont', 'Matériaux'],
  ['GOLD', 'Barrick', 'Matériaux'],
  ['AEM', 'Agnico Eagle', 'Matériaux'],
  ['WPM', 'Wheaton Precious Metals', 'Matériaux'],
  ['SCCO', 'Southern Copper', 'Matériaux'],
  ['MP', 'MP Materials', 'Matériaux'],
  ['ALB', 'Albemarle', 'Matériaux'],
  ['CF', 'CF Industries', 'Matériaux'],
  ['MOS', 'Mosaic', 'Matériaux'],
  ['CTVA', 'Corteva', 'Matériaux'],
  ['VMC', 'Vulcan Materials', 'Matériaux'],
  ['MLM', 'Martin Marietta', 'Matériaux'],
  ['BALL', 'Ball', 'Matériaux'],
  ['IP', 'International Paper', 'Matériaux'],
  ['AA', 'Alcoa', 'Matériaux'],
  ['CLF', 'Cleveland-Cliffs', 'Matériaux'],
  ['X', 'U.S. Steel', 'Matériaux'],
  ['RIO', 'Rio Tinto', 'Matériaux'],
  ['BHP', 'BHP', 'Matériaux'],
  ['VALE', 'Vale', 'Matériaux'],
  ['HL', 'Hecla Mining', 'Matériaux'],
  ['CDE', 'Coeur Mining', 'Matériaux'],
  ['PAAS', 'Pan American Silver', 'Matériaux'],
  ['NEE', 'NextEra Energy', 'Services publics'],
  ['DUK', 'Duke Energy', 'Services publics'],
  ['SO', 'Southern Company', 'Services publics'],
  ['D', 'Dominion Energy', 'Services publics'],
  ['AEP', 'American Electric Power', 'Services publics'],
  ['EXC', 'Exelon', 'Services publics'],
  ['SRE', 'Sempra', 'Services publics'],
  ['XEL', 'Xcel Energy', 'Services publics'],
  ['PEG', 'PSEG', 'Services publics'],
  ['ED', 'Consolidated Edison', 'Services publics'],
  ['WEC', 'WEC Energy', 'Services publics'],
  ['ES', 'Eversource', 'Services publics'],
  ['EIX', 'Edison International', 'Services publics'],
  ['PCG', 'PG&E', 'Services publics'],
  ['CEG', 'Constellation Energy', 'Services publics'],
  ['VST', 'Vistra', 'Services publics'],
  ['NRG', 'NRG Energy', 'Services publics'],
  ['AWK', 'American Water Works', 'Services publics'],
  ['PLD', 'Prologis', 'Immobilier'],
  ['AMT', 'American Tower', 'Immobilier'],
  ['CCI', 'Crown Castle', 'Immobilier'],
  ['EQIX', 'Equinix', 'Immobilier'],
  ['DLR', 'Digital Realty', 'Immobilier'],
  ['PSA', 'Public Storage', 'Immobilier'],
  ['O', 'Realty Income', 'Immobilier'],
  ['SPG', 'Simon Property', 'Immobilier'],
  ['WELL', 'Welltower', 'Immobilier'],
  ['VICI', 'VICI Properties', 'Immobilier'],
  ['AVB', 'AvalonBay', 'Immobilier'],
  ['EQR', 'Equity Residential', 'Immobilier'],
  ['EXR', 'Extra Space Storage', 'Immobilier'],
  ['IRM', 'Iron Mountain', 'Immobilier'],
  ['SBAC', 'SBA Communications', 'Immobilier'],
  ['INVH', 'Invitation Homes', 'Immobilier'],
  ['Z', 'Zillow', 'Immobilier'],
  ['OPEN', 'Opendoor', 'Immobilier'],
  ['VOO', 'ETF S&P 500 Vanguard', 'Indices / ETF'],
  ['IVV', 'ETF S&P 500 iShares', 'Indices / ETF'],
  ['VUG', 'ETF croissance', 'Indices / ETF'],
  ['VTV', 'ETF valeur', 'Indices / ETF'],
  ['VEA', 'ETF marchés développés Vanguard', 'Indices / ETF'],
  ['VWO', 'ETF émergents Vanguard', 'Indices / ETF'],
  ['IJH', 'ETF moyennes capitalisations', 'Indices / ETF'],
  ['IJR', 'ETF petites capitalisations', 'Indices / ETF'],
  ['MDY', 'ETF S&P 400', 'Indices / ETF'],
  ['XLY', 'ETF Consommation discrétionnaire', 'Indices / ETF'],
  ['XLP', 'ETF Consommation de base', 'Indices / ETF'],
  ['XLI', 'ETF Industrie', 'Indices / ETF'],
  ['XLB', 'ETF Matériaux', 'Indices / ETF'],
  ['XLU', 'ETF Services publics', 'Indices / ETF'],
  ['XLRE', 'ETF Immobilier', 'Indices / ETF'],
  ['XLC', 'ETF Communication', 'Indices / ETF'],
  ['KRE', 'ETF banques régionales', 'Indices / ETF'],
  ['KBE', 'ETF banques', 'Indices / ETF'],
  ['XBI', 'ETF biotechnologie', 'Indices / ETF'],
  ['IBB', 'ETF biotechnologie Nasdaq', 'Indices / ETF'],
  ['IGV', 'ETF logiciels', 'Indices / ETF'],
  ['SKYY', 'ETF cloud', 'Indices / ETF'],
  ['BOTZ', 'ETF robotique et IA', 'Indices / ETF'],
  ['QTUM', 'ETF informatique quantique', 'Indices / ETF'],
  ['ARKG', 'ETF génomique', 'Indices / ETF'],
  ['ARKW', 'ETF internet', 'Indices / ETF'],
  ['TAN', 'ETF solaire', 'Indices / ETF'],
  ['ICLN', 'ETF énergie propre', 'Indices / ETF'],
  ['URA', 'ETF uranium', 'Indices / ETF'],
  ['LIT', 'ETF lithium', 'Indices / ETF'],
  ['COPX', 'ETF cuivre', 'Indices / ETF'],
  ['GDX', 'ETF mines d’or', 'Indices / ETF'],
  ['GDXJ', 'ETF mines d’or juniors', 'Indices / ETF'],
  ['SIL', 'ETF argent', 'Indices / ETF'],
  ['SLV', 'ETF Argent', 'Indices / ETF'],
  ['IAU', 'ETF Or iShares', 'Indices / ETF'],
  ['UNG', 'ETF gaz naturel', 'Indices / ETF'],
  ['DBC', 'ETF matières premières', 'Indices / ETF'],
  ['BITO', 'ETF bitcoin à terme', 'Indices / ETF'],
  ['IBIT', 'ETF Bitcoin iShares', 'Indices / ETF'],
  ['FBTC', 'ETF Bitcoin Fidelity', 'Indices / ETF'],
  ['ETHA', 'ETF Ethereum iShares', 'Indices / ETF'],
  ['HYG', 'ETF obligations à haut rendement', 'Indices / ETF'],
  ['LQD', 'ETF obligations d’entreprises', 'Indices / ETF'],
  ['IEF', 'ETF Trésor 7-10 ans', 'Indices / ETF'],
  ['SHY', 'ETF Trésor 1-3 ans', 'Indices / ETF'],
  ['TIP', 'ETF obligations indexées', 'Indices / ETF'],
  ['AGG', 'ETF obligations agrégées', 'Indices / ETF'],
  ['BND', 'ETF obligations Vanguard', 'Indices / ETF'],
  ['EWJ', 'ETF Japon', 'Indices / ETF'],
  ['EWZ', 'ETF Brésil', 'Indices / ETF'],
  ['EWG', 'ETF Allemagne', 'Indices / ETF'],
  ['EWU', 'ETF Royaume-Uni', 'Indices / ETF'],
  ['EWY', 'ETF Corée du Sud', 'Indices / ETF'],
  ['EWT', 'ETF Taïwan', 'Indices / ETF'],
  ['FXI', 'ETF Chine', 'Indices / ETF'],
  ['KWEB', 'ETF internet chinois', 'Indices / ETF'],
  ['INDA', 'ETF Inde', 'Indices / ETF'],
  ['VGK', 'ETF Europe', 'Indices / ETF'],
  ['UUP', 'ETF dollar américain', 'Indices / ETF'],
  ['VXX', 'ETF volatilité', 'Indices / ETF'],
  ['SCHD', 'ETF dividendes', 'Indices / ETF'],
  ['VIG', 'ETF croissance du dividende', 'Indices / ETF'],
  ['JEPI', 'ETF revenu JPMorgan', 'Indices / ETF'],
  ['MTUM', 'ETF momentum', 'Indices / ETF'],
  ['QUAL', 'ETF qualité', 'Indices / ETF'],
  ['USMV', 'ETF faible volatilité', 'Indices / ETF'],
  ['TQQQ', 'ETF Nasdaq x3', 'Indices / ETF'],
  ['SQQQ', 'ETF Nasdaq inverse x3', 'Indices / ETF'],
  ['SPXL', 'ETF S&P 500 x3', 'Indices / ETF'],
  ['SPXS', 'ETF S&P 500 inverse x3', 'Indices / ETF'],
  ['SOXL', 'ETF semi-conducteurs x3', 'Indices / ETF'],
  ['SOXS', 'ETF semi-conducteurs inverse x3', 'Indices / ETF'],
];

export const ASSETS: Asset[] = RAW_ASSETS.map(([symbol, name, sector]) => ({
  symbol,
  name,
  sector,
}));

export const ASSET_SYMBOLS = new Set(ASSETS.map((asset) => asset.symbol));
export const ALL_SYMBOLS = ASSETS.map((asset) => asset.symbol);
export const INDEX_SYMBOLS = ['SPY', 'QQQ', 'DIA', 'IWM'];

/* =========================================================
   CONSTANTES
   ========================================================= */

export const PERIODS: { value: Period; label: string }[] = [
  { value: '5min', label: '5 min' },
  { value: '15min', label: '15 min' },
  { value: '1h', label: '1 h' },
  { value: '1day', label: 'Jour' },
  { value: '1week', label: 'Semaine' },
  { value: '1month', label: 'Mois' },
];

export const INTRADAY: Period[] = ['5min', '15min', '1h'];

export const INITIAL_VISIBLE: Record<Period, number> = {
  '5min': 78,
  '15min': 100,
  '1h': 120,
  '1day': 130,
  '1week': 104,
  '1month': 60,
};

export const STARTING_CASH = 100000;
export const DEFAULT_USD_EUR = '0.92';
export const DEFAULT_FAVORITES = ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY', 'QQQ'];

export const LEVERAGES = [1, 2, 5, 10, 20, 50, 100, 200, 300, 500];
export const MAX_SAFETY = 0.995;

export const HISTORY_TTL_MS = 45 * 1000;

export const SPREAD_RATE = 0.0004;
export const HALF_SPREAD = SPREAD_RATE / 2;
export const FEE_RATE = 0.0005;
export const MIN_FEE_EUR = 1;
export const LIQ_RATIO = 0.2;
export const MARGIN_WARNING_RATIO = 0.45;

export const EPS = 1e-9;
export const EMPTY_BARS: Candle[] = [];

export const THEME = {
  background: '#101011',
  text: '#9a9aa0',
  grid: 'rgba(255,255,255,0.05)',
  border: '#2a2a2d',
  up: '#2ebd85',
  down: '#f6465d',
  upSoft: 'rgba(46,189,133,0.32)',
  downSoft: 'rgba(246,70,93,0.32)',
  accent: '#d8b46a',
};

export function emptyPortfolio(): Portfolio {
  return {
    cashEUR: STARTING_CASH,
    realizedPnL: 0,
    feesPaidEUR: 0,
    positions: [],
    orders: [],
    trades: [],
  };
}

/* =========================================================
   FORMATAGE
   ========================================================= */

const eurFormat = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 2,
});
const usdFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
const numFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const compactFormat = new Intl.NumberFormat('fr-FR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const moneyEUR = (value: number) => eurFormat.format(value);
export const numberFormat = (value: number) => numFormat.format(value);
export const compactNumber = (value: number) => compactFormat.format(value);

export function moneyUSD(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '—';
  return usdFormat.format(value);
}

export function percentFormat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)} %`;
}

/** Variation avec flèche : ▲ en hausse, ▼ en baisse. */
export function arrowPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const arrow = Math.abs(value) < 0.005 ? '' : value > 0 ? '▲ ' : '▼ ';
  return `${arrow}${value >= 0 ? '+' : ''}${value.toFixed(2)} %`;
}

export function signClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (Math.abs(value) < 0.005) return '';
  return value > 0 ? 'pos' : 'neg';
}

/** Lit un prix saisi avec virgule ou point. Renvoie NaN si vide ou invalide. */
export function parseDecimal(text: string): number {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  return cleaned === '' ? Number.NaN : Number(cleaned);
}

/** Valeur numérique positive ou undefined (champ vide / invalide). */
export function positiveOrUndefined(text: string): number | undefined {
  const value = parseDecimal(text);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export const cleanDecimal = (text: string) => text.replace(/[^0-9.,]/g, '');

export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} j`;
}

export function formatAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return seconds < 60 ? `${seconds} s` : formatDuration(ms);
}

export const nyIntraday = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
});
export const nyDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  day: '2-digit',
  month: 'short',
});
export const nyFull = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'America/New_York',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const utcDay = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: '2-digit',
});

/* =========================================================
   MARCHÉ AMÉRICAIN (lun-ven, 9h30-16h00 heure de New York)
   ========================================================= */

const nyClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false,
});

export function getMarketStatus(now: number): { open: boolean; label: string } {
  const parts = nyClock.formatToParts(new Date(now));
  const get = (type: string) => parts.find((part) => part.type === type)?.value;

  const weekday = get('weekday');
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minutes = hour * 60 + Number(get('minute'));

  if (weekday === 'Sat' || weekday === 'Sun') {
    return { open: false, label: 'Marché US fermé (week-end)' };
  }
  if (minutes < 570) return { open: false, label: 'Marché US : avant l’ouverture' };
  if (minutes >= 960) return { open: false, label: 'Marché US fermé' };
  return { open: true, label: 'Marché US ouvert' };
}

/* =========================================================
   CALCULS DE PORTEFEUILLE (affichage ; l'exécution est côté serveur)
   ========================================================= */

export const askOf = (price: number) => price * (1 + HALF_SPREAD);
export const bidOf = (price: number) => price * (1 - HALF_SPREAD);
export const feeFor = (notionalEUR: number) => Math.max(MIN_FEE_EUR, notionalEUR * FEE_RATE);

export function positionPnL(position: Position, fx: number): number {
  return (position.lastPriceUSD * fx - position.averagePriceEUR) * position.quantity;
}

export function positionNotional(position: Position, fx: number): number {
  return Math.abs(position.quantity) * position.lastPriceUSD * fx;
}

/* =========================================================
   INDICATEURS DE BASE (MM, EMA, Bollinger, RSI, MACD, ATR, stochastique)
   ========================================================= */

export function calculateSMA(data: Candle[], period: number): LineData<Time>[] {
  const result: LineData<Time>[] = [];
  if (data.length < period) return result;

  let sum = 0;

  for (let i = 0; i < data.length; i++) {
    sum += data[i].close;
    if (i >= period) sum -= data[i - period].close;
    if (i >= period - 1) result.push({ time: data[i].time, value: sum / period });
  }

  return result;
}

function calculateEMAValues(values: number[], period: number): number[] {
  const result = new Array<number>(values.length).fill(Number.NaN);
  if (values.length < period) return result;

  const multiplier = 2 / (period + 1);
  let average = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;

  result[period - 1] = average;

  for (let i = period; i < values.length; i++) {
    average = values[i] * multiplier + average * (1 - multiplier);
    result[i] = average;
  }

  return result;
}

export function calculateEMA(data: Candle[], period: number): LineData<Time>[] {
  const emaValues = calculateEMAValues(
    data.map((item) => item.close),
    period,
  );

  return data
    .map((item, index) => ({ time: item.time, value: emaValues[index] }))
    .filter((item) => Number.isFinite(item.value));
}

export function calculateBollinger(data: Candle[], period = 20) {
  const upper: LineData<Time>[] = [];
  const middle: LineData<Time>[] = [];
  const lower: LineData<Time>[] = [];

  let sum = 0;
  let sumSquares = 0;

  for (let i = 0; i < data.length; i++) {
    const close = data[i].close;
    sum += close;
    sumSquares += close * close;

    if (i >= period) {
      const old = data[i - period].close;
      sum -= old;
      sumSquares -= old * old;
    }

    if (i >= period - 1) {
      const average = sum / period;
      const variance = Math.max(sumSquares / period - average * average, 0);
      const deviation = Math.sqrt(variance);

      upper.push({ time: data[i].time, value: average + 2 * deviation });
      middle.push({ time: data[i].time, value: average });
      lower.push({ time: data[i].time, value: average - 2 * deviation });
    }
  }

  return { upper, middle, lower };
}

export function calculateRSI(data: Candle[], period = 14): LineData<Time>[] {
  if (data.length <= period) return [];

  const result: LineData<Time>[] = [];
  let averageGain = 0;
  let averageLoss = 0;

  for (let i = 1; i <= period; i++) {
    const difference = data[i].close - data[i - 1].close;
    if (difference > 0) averageGain += difference;
    else averageLoss += Math.abs(difference);
  }

  averageGain /= period;
  averageLoss /= period;

  const getRSI = () => {
    if (averageGain === 0 && averageLoss === 0) return 50;
    if (averageLoss === 0) return 100;
    if (averageGain === 0) return 0;
    return 100 - 100 / (1 + averageGain / averageLoss);
  };

  result.push({ time: data[period].time, value: getRSI() });

  for (let i = period + 1; i < data.length; i++) {
    const difference = data[i].close - data[i - 1].close;

    averageGain = (averageGain * (period - 1) + Math.max(difference, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-difference, 0)) / period;

    result.push({ time: data[i].time, value: getRSI() });
  }

  return result;
}

export function calculateMACD(data: Candle[]) {
  const macd: LineData<Time>[] = [];
  const signal: LineData<Time>[] = [];
  const histogram: HistogramData<Time>[] = [];

  if (data.length < 35) return { macd, signal, histogram };

  const closes = data.map((item) => item.close);
  const fast = calculateEMAValues(closes, 12);
  const slow = calculateEMAValues(closes, 26);

  const valid: { index: number; value: number }[] = [];

  for (let i = 0; i < data.length; i++) {
    if (Number.isFinite(fast[i]) && Number.isFinite(slow[i])) {
      valid.push({ index: i, value: fast[i] - slow[i] });
    }
  }

  const signalValues = calculateEMAValues(
    valid.map((item) => item.value),
    9,
  );

  valid.forEach((item, index) => {
    const time = data[item.index].time;
    macd.push({ time, value: item.value });

    const signalValue = signalValues[index];

    if (Number.isFinite(signalValue)) {
      signal.push({ time, value: signalValue });

      const difference = item.value - signalValue;

      histogram.push({
        time,
        value: difference,
        color: difference >= 0 ? THEME.upSoft : THEME.downSoft,
      });
    }
  });

  return { macd, signal, histogram };
}

export function calculateATR(data: Candle[], period = 14): number | null {
  if (data.length <= period) return null;

  const ranges: number[] = [];

  for (let i = 1; i < data.length; i++) {
    const previousClose = data[i - 1].close;

    ranges.push(
      Math.max(
        data[i].high - data[i].low,
        Math.abs(data[i].high - previousClose),
        Math.abs(data[i].low - previousClose),
      ),
    );
  }

  let atr = ranges.slice(0, period).reduce((sum, value) => sum + value, 0) / period;

  for (let i = period; i < ranges.length; i++) {
    atr = (atr * (period - 1) + ranges[i]) / period;
  }

  return atr;
}

export function calculateStochastic(data: Candle[], period = 14) {
  if (data.length < period) return { k: null as number | null, d: null as number | null };

  const kValues: number[] = [];

  for (let i = period - 1; i < data.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;

    for (let j = i - period + 1; j <= i; j++) {
      if (data[j].high > highest) highest = data[j].high;
      if (data[j].low < lowest) lowest = data[j].low;
    }

    const range = highest - lowest;
    kValues.push(range === 0 ? 50 : ((data[i].close - lowest) / range) * 100);
  }

  const recent = kValues.slice(-3);

  return {
    k: kValues[kValues.length - 1],
    d: recent.length === 3 ? recent.reduce((sum, v) => sum + v, 0) / 3 : null,
  };
}

/** Complète une série avec des points vides : les index logiques restent alignés sur le graphique principal. */
export function alignLine(bars: Candle[], points: LineData<Time>[]): LinePoint[] {
  const map = new Map<number, number>();
  points.forEach((point) => map.set(Number(point.time), point.value));

  return bars.map((bar) => {
    const value = map.get(Number(bar.time));
    return value === undefined ? { time: bar.time } : { time: bar.time, value };
  });
}

export function alignHistogram(bars: Candle[], points: HistogramData<Time>[]): HistPoint[] {
  const map = new Map<number, HistogramData<Time>>();
  points.forEach((point) => map.set(Number(point.time), point));

  return bars.map((bar) => map.get(Number(bar.time)) ?? { time: bar.time });
}

/** Tableau de valeurs (NaN = vide) → série alignée sur les bougies. */
export function toLineData(bars: Candle[], values: number[] | undefined): LinePoint[] {
  return bars.map((bar, i) => {
    const v = values?.[i];
    return v !== undefined && Number.isFinite(v)
      ? { time: bar.time, value: v }
      : { time: bar.time };
  });
}

export function toHistData(
  bars: Candle[],
  values: number[] | undefined,
  positive: string,
  negative: string,
): HistPoint[] {
  return bars.map((bar, i) => {
    const v = values?.[i];
    return v !== undefined && Number.isFinite(v)
      ? { time: bar.time, value: v, color: v >= 0 ? positive : negative }
      : { time: bar.time };
  });
}

/* =========================================================
   GRAPHIQUES : OUTILS
   ========================================================= */

export function chartOptions(
  element: HTMLElement,
  height: number,
  extra: DeepPartial<ChartOptions> = {},
): DeepPartial<ChartOptions> {
  return {
    width: Math.max(element.clientWidth, 280),
    height,
    layout: {
      background: { type: ColorType.Solid, color: THEME.background },
      textColor: THEME.text,
      fontFamily: '"IBM Plex Sans", Inter, system-ui, sans-serif',
      fontSize: 11,
      attributionLogo: true,
    },
    grid: {
      vertLines: { color: THEME.grid },
      horzLines: { color: THEME.grid },
    },
    ...extra,
  };
}

export function watchSize(element: HTMLElement, chart: IChartApi, minHeight: number) {
  const observer = new ResizeObserver(() => {
    if (element.clientWidth > 0) {
      chart.applyOptions({
        width: element.clientWidth,
        height: Math.max(element.clientHeight, minHeight),
      });
    }
  });

  observer.observe(element);

  return () => observer.disconnect();
}
