/* Contenu de l'Académie Meridian. Texte pédagogique uniquement : rien ici n'est un conseil d'investissement.
   Marqueurs dans le texte : **gras**, `code`. */

export type CaseSeries = {
  label: string; color: string; symbol?: string; points?: [string, number][];
  /** afficher le cours brut (sans base 100) */ raw?: boolean;
  /** superposer une moyenne mobile de N jours */ ma?: number;
  /** marquer automatiquement les croisements prix / moyenne mobile */ markCross?: boolean;
  /** valeurs brutes sur l'axe de gauche (taux, inflation en %) */ axis?: 'left';
};
export type CaseStudy = {
  title: string;
  from: string;
  to: string;
  series: CaseSeries[];
  /** true = repères approximatifs écrits à la main (la source gratuite ne remonte pas avant ~2016) */
  approx?: boolean;
  read: string[];
};
export type Lesson = {
  id: string;
  title: string;
  body: string[];
  key?: string[];
  tool?: 'taylor' | 'fx' | 'debt' | 'npv' | 'dcf' | 'lbo' | 'bond' | 'option' | 'portfolio' | 'var' | 'sizer' | 'expectancy' | 'perf' | 'rr' | 'compound' | 'recovery' | 'payoff' | 'valuation' | 'trainer' | 'earnings';
  study?: CaseStudy;
};
export type Quiz = { q: string; options: string[]; answer: number; why: string };
export type Module = { part: string; id: string; title: string; level: 'Débutant' | 'Intermédiaire' | 'Avancé'; minutes: number; intro: string; lessons: Lesson[]; quiz: Quiz[] };

const BASE_MODULES: Module[] = [
  /* ================================================================= 1 */
  {
    part: 'Bourse et trading',
    id: 'bases',
    title: 'Comment fonctionne la bourse',
    level: 'Débutant',
    minutes: 40,
    intro: 'Tout ce qu’il faut comprendre avant de passer un premier ordre : ce qu’est une action, qui achète et vend, comment un prix se forme, et les types d’ordres.',
    lessons: [
      {
        id: 'action',
        title: 'Une action, un marché, un prix',
        body: [
          'Une **action** est une part de propriété d’une entreprise. Si une société est découpée en 1 milliard d’actions et que tu en détiens 100, tu possèdes un dix-millionième d’elle : une part de ses bénéfices futurs (dividendes ou croissance de la valeur) et un droit de vote en assemblée.',
          'Quand une entreprise entre en bourse (**introduction en bourse, IPO**), elle vend des actions neuves à des investisseurs : c’est le **marché primaire**. Ensuite, ces actions s’échangent entre investisseurs, sans que l’entreprise reçoive d’argent : c’est le **marché secondaire**, celui sur lequel tu trades.',
          'Le **prix** d’une action n’est fixé par personne. Il est le dernier point d’accord entre un acheteur et un vendeur. S’il y a plus d’acheteurs pressés que de vendeurs, les acheteurs doivent monter leur offre pour être servis : le prix monte. Dans le cas contraire, il baisse. Tout le reste (actualités, bénéfices, taux d’intérêt) n’agit que par ce mécanisme : changer le nombre et l’urgence des acheteurs et des vendeurs.',
          'La **capitalisation boursière** est le prix de l’action multiplié par le nombre d’actions. C’est la valeur que le marché donne à l’entreprise entière. Une action à 500 $ n’est pas forcément « plus chère » qu’une action à 20 $ : tout dépend du nombre d’actions et de la valeur de l’entreprise.',
        ],
        key: ['Une action = une part de propriété.', 'Le prix naît de l’offre et de la demande, pas d’un décret.', 'Le prix seul ne dit rien : regarde la capitalisation.'],
      },
      {
        id: 'carnet',
        title: 'Le carnet d’ordres, le bid, l’ask et le spread',
        body: [
          'Chaque valeur a un **carnet d’ordres** : la liste de tous les ordres d’achat (le **bid**, du plus haut au plus bas) et de vente (l’**ask**, du plus bas au plus haut) en attente. Le meilleur bid est le prix le plus haut qu’un acheteur accepte de payer, le meilleur ask le prix le plus bas qu’un vendeur accepte.',
          'L’écart entre les deux est le **spread**. Si le bid est 100,00 $ et l’ask 100,02 $, le spread est 0,02 $. Chaque aller-retour (acheter puis revendre tout de suite) te coûte ce spread : c’est un coût invisible mais réel. Plus une valeur est échangée (liquide), plus le spread est étroit.',
          'La **liquidité** désigne la facilité à acheter ou vendre sans bouger le prix. Une grande entreprise du S&P 500 échange des millions d’actions par jour : tu entres et sors en un clin d’œil. Une petite valeur peu échangée peut avoir un spread de plusieurs pourcents, et ton propre ordre peut déplacer le prix. Pour débuter, préfère toujours les valeurs très liquides.',
          'La **profondeur** (nombre d’actions affichées à chaque niveau du carnet) montre où le marché « résiste » : si 50 000 actions sont à vendre à 101 $ et seulement 500 à 100,50 $, le prix franchira facilement 100,50 mais butera sur 101. Meridian affiche le bid, l’ask et les quantités dans l’onglet Graphique.',
        ],
        key: ['Tu achètes à l’ask, tu vends au bid : le spread est un coût.', 'Liquidité élevée = spread étroit et exécution propre.'],
      },
      {
        id: 'ordres',
        title: 'Les types d’ordres',
        body: [
          'Un **ordre au marché** s’exécute tout de suite au meilleur prix disponible. C’est rapide, mais le prix exact n’est pas garanti : sur une valeur nerveuse, tu peux être servi plus cher que prévu. Cet écart s’appelle le **slippage** (glissement).',
          'Un **ordre à cours limité** fixe un prix maximum (achat) ou minimum (vente). Il garantit le prix mais pas l’exécution : si le marché n’atteint jamais ton niveau, l’ordre reste en attente. C’est l’ordre du trader patient.',
          'Un **ordre stop** se déclenche quand le prix touche un seuil. Un **stop-loss** placé sous ton prix d’achat te sort automatiquement si le prix baisse trop : il limite ta perte. Un **stop-limite** combine les deux : une fois le seuil touché, un ordre limité est envoyé. Attention : en cas de trou de cotation (annonce de résultats, nouvelle choc), le prix peut sauter au-delà de ton stop et l’exécution se fait plus loin : le stop n’est pas une garantie absolue.',
          'Un **take-profit** est un ordre de vente à cours limité placé au-dessus de ton prix d’entrée pour encaisser un gain prévu. Un bon plan de trade définit toujours à l’avance l’entrée, le stop et l’objectif : trois chiffres avant de cliquer.',
        ],
        key: ['Marché = rapide mais prix incertain ; limite = prix certain mais exécution incertaine.', 'Un stop limite la perte mais ne la garantit pas en cas de trou de cotation.'],
      },
      {
        id: 'short',
        title: 'Acheter, vendre à découvert, levier',
        body: [
          'Acheter (**position longue**) : tu gagnes si le prix monte. Ta perte maximale est ce que tu as investi (l’action ne peut pas descendre sous 0).',
          'La **vente à découvert** (position courte) : tu empruntes des actions, tu les vends tout de suite, et tu les rachètes plus tard en espérant un prix plus bas. Tu gagnes si le prix baisse. Mais le risque est asymétrique : un prix ne peut pas passer sous 0, mais il peut monter sans limite. Ta perte théorique est donc illimitée, et tu paies des frais d’emprunt.',
          'Le **levier** consiste à trader plus gros que ton capital en empruntant. Avec un levier de 3, 1 000 € contrôlent 3 000 € d’actions : un mouvement de +1 % rapporte 3 %, mais −1 % coûte 3 %. Le levier ne crée pas d’avantage, il amplifie tout, y compris les erreurs. Si les pertes dépassent la marge exigée, le courtier réclame des fonds (**appel de marge**) ou liquide la position de force.',
          'Sur Meridian, tout est en argent virtuel : c’est l’endroit idéal pour tester le levier et la vente à découvert sans risque, mais aussi pour constater à quelle vitesse ils font perdre un compte quand on les utilise mal.',
        ],
        key: ['Short : gain limité, perte potentiellement illimitée.', 'Le levier amplifie les gains ET les pertes ; il ne remplace jamais une stratégie.'],
      },
      {
        id: 'horaires',
        title: 'Horaires, indices et ETF',
        body: [
          'La bourse américaine est ouverte de **9 h 30 à 16 h, heure de New York**, soit 15 h 30 à 22 h à Paris (les décalages d’heure d’été peuvent le faire varier de quelques semaines). Avant et après, il existe des séances **pré-marché et post-marché** : moins de monde, spreads plus larges, prix plus erratiques.',
          'Un **indice** est un panier de valeurs résumé en un chiffre. Le **S&P 500** regroupe les 500 plus grandes entreprises américaines, le **Nasdaq 100** les 100 plus grandes valeurs non financières du Nasdaq (très tech), le **Dow Jones** 30 grandes entreprises. Ils servent de baromètre et de référence : battre le marché signifie faire mieux que le S&P 500.',
          'Un **ETF** (fonds indiciel coté) est un panier de titres qui s’achète comme une action. L’ETF `SPY` ou `VOO` copie le S&P 500 ; `XLK` copie le secteur technologie ; `GLD` suit l’or ; `TLT` suit des obligations d’État longues. Les ETF permettent de trader un thème entier sans choisir une entreprise.',
          'Les **secteurs** (technologie, énergie, santé, finance…) ne bougent pas tous ensemble. Les comparer, c’est comprendre où l’argent circule : c’est l’idée de la carte « Market City » de l’onglet Lab 3D.',
        ],
        key: ['Marché US : 15 h 30 – 22 h à Paris.', 'Un ETF = un panier échangeable comme une action.'],
      },
    ],
    quiz: [
      { q: 'Tu vois un bid à 50,00 $ et un ask à 50,10 $. Si tu achètes au marché puis revends immédiatement, que se passe-t-il ?', options: ['Tu gagnes 0,10 $ par action', 'Tu perds environ le spread de 0,10 $ par action', 'Tu ne perds ni ne gagnes rien', 'Tu gagnes le bid'], answer: 1, why: 'Tu achètes à l’ask (50,10) et tu revends au bid (50,00) : le spread est un coût d’aller-retour.' },
      { q: 'Quel ordre garantit le prix mais pas l’exécution ?', options: ['Ordre au marché', 'Ordre à cours limité', 'Appel de marge', 'Ordre de liquidation'], answer: 1, why: 'Un ordre limité n’est exécuté qu’au prix demandé ou mieux ; il peut ne jamais l’être.' },
      { q: 'Quelle est la perte maximale d’une position longue sur une action sans levier ?', options: ['Illimitée', 'Le montant investi', '50 % du montant', 'Elle n’existe pas'], answer: 1, why: 'Une action peut tomber à 0, pas en dessous : tu perds au plus ce que tu as investi.' },
      { q: 'Pourquoi la vente à découvert est-elle plus risquée qu’un achat ?', options: ['Les frais sont toujours plus élevés', 'Le prix peut monter sans limite, donc la perte aussi', 'Elle est interdite hors séance', 'Elle n’a pas de stop possible'], answer: 1, why: 'Un prix ne peut pas passer sous 0, mais il n’a pas de plafond : la perte potentielle d’un short est théoriquement illimitée.' },
      { q: 'Un levier de 4 : l’actif baisse de 5 %. Quelle perte sur ton capital engagé ?', options: ['5 %', '9 %', '20 %', '4 %'], answer: 2, why: '5 % × 4 = 20 % de ton capital engagé.' },
    ],
  },

  /* ================================================================= 2 */
  {
    part: 'Bourse et trading',
    id: 'graphiques',
    title: 'Lire un graphique : tendances, supports et résistances',
    level: 'Débutant',
    minutes: 50,
    intro: 'Le graphique est une carte de la psychologie des acheteurs et des vendeurs. On apprend à lire les bougies, repérer une tendance, et tracer les supports et les résistances.',
    lessons: [
      {
        id: 'bougies',
        title: 'La bougie japonaise',
        body: [
          'Une bougie résume une période (une minute, un jour…) en quatre prix : **ouverture, plus haut, plus bas, clôture**. Le **corps** va de l’ouverture à la clôture ; les **mèches** montrent les extrêmes touchés. Sur Meridian, vert = clôture au-dessus de l’ouverture, rouge = en dessous.',
          'Ce qui compte, c’est l’histoire racontée par la forme. Un grand corps vert avec peu de mèche : les acheteurs ont dominé toute la période. Une longue mèche basse avec une clôture haute : les vendeurs ont fait chuter le prix, puis les acheteurs l’ont repris (rejet d’un bas). Un corps minuscule avec deux mèches : l’indécision (« doji »).',
          'Une bougie n’est jamais un signal à elle seule. Une longue mèche haute ne vaut le coup d’être remarquée que si elle apparaît à un endroit qui compte (une résistance, un sommet) et avec du volume. Beaucoup de débutants apprennent 30 figures de bougies : inutile, comprends plutôt **qui a gagné la bataille** dans chaque bougie.',
        ],
        key: ['Quatre prix : ouverture, haut, bas, clôture.', 'Les mèches montrent les rejets de prix.'],
      },
      {
        id: 'tendance',
        title: 'La tendance',
        body: [
          'Une **tendance haussière** est une suite de **sommets plus hauts et de creux plus hauts**. Une tendance baissière, l’inverse : sommets et creux plus bas. Entre les deux, un marché sans direction, en **range**, oscille entre deux niveaux.',
          'Le trader suit une règle simple : **la tendance est ton amie jusqu’à ce qu’elle casse**. Tant que les creux montent, acheter les replis est plus logique que parier sur un retournement. Chercher à deviner le sommet est l’un des paris les plus coûteux.',
          'Une tendance dépend de l’échelle de temps : un titre peut baisser sur 5 minutes, monter sur 3 mois et baisser sur 10 ans. Regarde toujours **plusieurs échelles** : la grande échelle donne la direction, la petite sert à placer l’entrée. Un achat sur 15 minutes dans une tendance baissière journalière est un combat contre le courant.',
          'Pour confirmer une tendance, les traders utilisent les **moyennes mobiles** (voir module 3) ou tracent une **ligne de tendance** reliant les creux (en hausse) ou les sommets (en baisse). Une ligne de tendance touchée au moins trois fois devient significative.',
        ],
        key: ['Haussier : sommets et creux plus hauts.', 'Regarde plusieurs échelles de temps : grande = direction, petite = timing.'],
      },
      {
        id: 'supports',
        title: 'Supports et résistances',
        body: [
          'Un **support** est une zone de prix où les acheteurs sont intervenus plusieurs fois et ont arrêté une baisse. Une **résistance** est une zone où les vendeurs ont bloqué plusieurs fois une hausse. Ce sont des **zones**, pas des lignes au centime : trace-les comme des bandes d’épaisseur raisonnable.',
          'Pourquoi ça marche ? Par mémoire collective. Ceux qui ont acheté à 100 $ avant une chute à 90 $ veulent « se refaire » : dès que le prix revient à 100 $, ils vendent, ce qui crée une résistance. Ceux qui ont raté une hausse placent des ordres d’achat sur les replis. Plus un niveau a été testé, plus il y a d’ordres en attente… jusqu’à ce qu’il cède.',
          'Une règle clé : **un support cassé devient une résistance, et inversement**. Si le prix perce 100 $ vers le haut puis revient le tester, 100 $ agit souvent désormais comme support (« retest »). Les **nombres ronds** (100, 500, 1 000) et les **plus hauts/plus bas historiques** attirent aussi beaucoup d’ordres.',
          'Attention aux **fausses cassures** : le prix dépasse une résistance, attire les acheteurs, puis retombe en dessous. Pour limiter les pièges : attends une clôture au-delà du niveau (pas juste une mèche), exige un volume plus fort que la moyenne, et préfère le retest réussi à la première bougie de cassure.',
          'Dans l’onglet Graphique de Meridian, les niveaux automatiques proposent des zones calculées sur les creux et sommets passés. Compare-les aux tiens : c’est le meilleur exercice.',
        ],
        key: ['Une zone, pas une ligne exacte.', 'Support cassé = résistance (retest).', 'Une mèche n’est pas une cassure : attends la clôture et le volume.'],
        study: {
          title: 'Exercice : repère les zones sur le S&P 500 en 2022',
          from: '2021-12-01',
          to: '2022-12-31',
          series: [{ label: 'SPY (S&P 500)', color: '#7dd3fc', symbol: 'SPY' }],
          read: [
            'Observe la chute de janvier à juin 2022, le rebond de l’été, puis le nouveau creux d’octobre : le creux de juin a fait office de support, et l’été de 2022 a buté sur une résistance avant de rechuter.',
            'Exercice : trace sur papier les deux niveaux où le prix a rebondi le plus souvent, puis vérifie sur le graphique principal de Meridian (SPY, journalier).',
          ],
        },
      },
      {
        id: 'volume',
        title: 'Le volume : la preuve',
        body: [
          'Le **volume** est le nombre d’actions échangées. Il mesure l’**engagement** derrière un mouvement. Une hausse sur fort volume est solide ; une hausse sur volume faible est suspecte (peu de monde y croit).',
          'Une cassure de résistance accompagnée d’un volume bien supérieur à la moyenne est plus crédible. À l’inverse, un nouveau sommet avec un volume en baisse est un signal de faiblesse (divergence).',
          'Les journées de **résultats trimestriels**, d’annonces de la banque centrale ou de grosses nouvelles produisent des volumes anormaux. Savoir à l’avance quand elles tombent (calendrier de Meridian) évite d’être pris au piège.',
        ],
      },
      {
        id: 'entrainement',
        title: 'Entraîne ton œil : reconnaître le régime du marché',
        body: [
          'Savoir dire en quelques secondes si un marché est **haussier, baissier, en range ou très volatil** est la compétence de base d’un trader : on ne joue pas la même stratégie dans chaque situation (suivre la tendance en tendance, acheter bas et vendre haut dans un range, réduire la taille quand la volatilité explose).',
          'L’outil ci-dessous génère des graphiques aléatoires. Réponds, lis l’explication, recommence : dix graphiques valent mieux qu’une page de théorie.',
        ],
        key: ['Tendance = sommets/creux de plus en plus hauts (ou bas)', 'Range = oscillation entre plancher et plafond', 'Régime différent = stratégie différente'],
        tool: 'trainer',
      },
    ],
    quiz: [
      { q: 'Quelle suite décrit une tendance haussière ?', options: ['Sommets plus hauts et creux plus bas', 'Sommets plus bas et creux plus bas', 'Sommets plus hauts et creux plus hauts', 'Des mèches très longues'], answer: 2, why: 'Une tendance haussière est une suite de sommets et de creux de plus en plus hauts.' },
      { q: 'Une résistance cassée vers le haut devient souvent…', options: ['Un support', 'Une résistance plus forte', 'Un niveau sans importance', 'Un point de stop obligatoire'], answer: 0, why: 'Le « flip » : ancienne résistance devenue support lors d’un retest.' },
      { q: 'Pourquoi attendre une clôture au-delà d’une résistance avant de croire à la cassure ?', options: ['Parce que les mèches sont interdites', 'Pour éviter les fausses cassures sur une simple mèche', 'Parce que la clôture est toujours plus haute', 'Pour payer moins de spread'], answer: 1, why: 'Une mèche peut dépasser un niveau puis retomber ; la clôture est plus significative.' },
      { q: 'Un nouveau sommet apparaît avec un volume nettement plus faible que le précédent. Que suggère-t-on ?', options: ['Une confirmation très forte', 'Un possible essoufflement', 'Une erreur de données', 'Rien'], answer: 1, why: 'Moins de participation derrière le mouvement peut signaler un essoufflement (divergence).' },
      { q: 'Une action baisse sur 5 minutes mais monte sur 3 mois. La tendance est…', options: ['Baissière', 'Haussière', 'Dépend de l’échelle de temps', 'Impossible à définir'], answer: 2, why: 'Une tendance se définit toujours par rapport à une échelle de temps.' },
    ],
  },

  /* ================================================================= 3 */
  {
    part: 'Bourse et trading',
    id: 'indicateurs',
    title: 'Les indicateurs techniques qui comptent',
    level: 'Intermédiaire',
    minutes: 60,
    intro: 'Moyennes mobiles, RSI, MACD, Bollinger, ATR, VWAP : comment ils sont calculés, ce qu’ils disent vraiment et leurs limites.',
    lessons: [
      {
        id: 'mm',
        title: 'Les moyennes mobiles (SMA et EMA)',
        body: [
          'La **moyenne mobile simple (SMA)** est la moyenne des N dernières clôtures. Une SMA 50 jours lisse les 50 derniers jours : elle filtre le bruit pour faire apparaître la tendance. La **moyenne mobile exponentielle (EMA)** donne plus de poids aux prix récents : elle réagit plus vite.',
          'Les périodes classiques : **20** (court terme), **50** (moyen terme), **200** (long terme, la plus suivie par les institutions). Un prix au-dessus de sa MM 200 est généralement dans une tendance de fond haussière.',
          'Les **croisements** : une MM courte qui passe au-dessus d’une MM longue (ex. 50 au-dessus de 200) est appelée **golden cross** ; l’inverse, **death cross**. Ce sont des signaux **en retard** : la moyenne est calculée sur le passé, donc elle confirme un mouvement déjà bien entamé. Ils fonctionnent bien en forte tendance et mal en range (beaucoup de faux signaux).',
          'Les moyennes servent aussi de **support/résistance dynamique** : dans une tendance saine, le prix rebondit souvent sur la MM 20 ou 50.',
        ],
        key: ['EMA réagit plus vite que SMA.', 'Les croisements sont en retard : ils confirment, ils ne prédisent pas.', 'Inutiles en marché sans tendance (range).'],
      },
      {
        id: 'cassure22',
        title: 'Exemple réel : le S&P 500 casse sa moyenne mobile à 200 jours (2022)',
        body: [
          'Voici le S&P 500 (via SPY) avec sa **MM 200** en pointillés jaunes. Pendant des mois, le prix reste au-dessus : tendance de fond haussière. Début 2022, il **casse** la moyenne vers le bas et peine ensuite à la reconquérir. Les flèches rouges et vertes marquent chaque passage du prix sous ou au-dessus de la moyenne.',
          'Ce qu’il faut observer : la cassure n’a pas annoncé le bas exact (le marché a encore perdu une partie importante), mais elle a signalé un **changement de régime** : on est passé d’un marché où l’on achète les creux à un marché où les rebonds se vendent. Elle ne prédit pas, elle classe l’environnement.',
          'Utilisation prudente : beaucoup de professionnels réduisent leur risque quand un indice est sous sa MM 200, et le reprennent quand il repasse au-dessus. Teste cette règle dans le constructeur de stratégies (indicateur « moyenne simple » de période 200, avec la condition « croise au-dessus » ou « croise en dessous »).',
        ],
        key: ['MM 200 = tendance de fond', 'La cassure classe le régime, elle ne prédit pas le bas', 'Signal en retard mais utile pour limiter les gros drawdowns'],
        study: {
          title: 'SPY (S&P 500) et sa MM 200 : septembre 2021 à décembre 2022',
          from: '2021-09-01', to: '2022-12-31',
          series: [{ label: 'SPY (prix)', color: '#7dd3fc', symbol: 'SPY', raw: true, ma: 200, markCross: true }],
          read: ['Repère la première flèche rouge : c’est la cassure. Observe ensuite les rebonds qui échouent sur la moyenne, qui joue le rôle de résistance dynamique.', 'Combien de temps le prix passe-t-il sous la moyenne ? Compare avec la durée de la hausse précédente.'],
        },
      },
      {
        id: 'covid-ma',
        title: 'Exemple réel : le krach du Covid et la MM 200 (2020)',
        body: [
          'Février-mars 2020 : le prix s’effondre en quelques semaines et traverse la MM 200 en pleine chute. Le signal est **tardif** (la moyenne est calculée sur 200 jours) : la cassure arrive après une grande partie de la baisse.',
          'La suite est tout aussi instructive : le rebond en V ramène le prix au-dessus de la MM 200 en quelques mois. Un investisseur qui était sorti à la cassure a évité une partie de la baisse, mais a aussi racheté plus haut. Aucun indicateur ne fait tout bien : c’est un compromis entre **protection** et **retard**.',
        ],
        key: ['Un signal de moyenne mobile est toujours en retard', 'En marché en V, on sort tard et on rentre plus haut', 'Protection contre les longues baisses, coût en cas de faux signal'],
        study: {
          title: 'SPY et sa MM 200 : octobre 2019 à décembre 2020',
          from: '2019-10-01', to: '2020-12-31',
          series: [{ label: 'SPY (prix)', color: '#7dd3fc', symbol: 'SPY', raw: true, ma: 200, markCross: true }],
          read: ['Repère le moment de la cassure et compare le niveau du prix à cet instant avec le plus bas atteint ensuite.', 'Quand la flèche verte revient, à quel niveau est le prix par rapport à la cassure ?'],
        },
      },
      {
        id: 'faux-signaux',
        title: 'Exemple réel : les faux signaux en marché sans tendance',
        body: [
          'Une moyenne mobile fonctionne bien quand le marché a une tendance, et mal quand il fait du **surplace**. Ici, les petites valeurs (IWM) oscillent autour de leur MM 200 : le prix la traverse plusieurs fois, chaque cassure est suivie d’un retour, et un système qui trade chaque croisement accumule de petites pertes et des frais. C’est le « whipsaw ».',
          'Comment s’en protéger : exiger une **confirmation** (clôture au-dessus pendant plusieurs jours, ou un écart minimum de quelques pourcents), combiner avec un filtre de volatilité, ou accepter que cette règle simple ait des périodes ingrates.',
        ],
        key: ['Pas de tendance = beaucoup de faux signaux', 'Les frais aggravent les allers-retours', 'Confirmation et filtres réduisent le bruit'],
        study: {
          title: 'IWM (petites valeurs américaines) et sa MM 200 : juin 2018 à décembre 2019',
          from: '2018-06-01', to: '2019-12-31',
          series: [{ label: 'IWM (prix)', color: '#7dd3fc', symbol: 'IWM', raw: true, ma: 200, markCross: true }],
          read: ['Compte les flèches : chaque paire rouge/verte est un aller-retour potentiellement perdant.', 'Compare avec l’exemple de 2022 : le nombre de croisements est-il plus faible quand la tendance est claire ?'],
        },
      },
      {
        id: 'rsi',
        title: 'Le RSI : mesurer l’élan',
        body: [
          'Le **RSI (Relative Strength Index)**, de Welles Wilder, compare les gains moyens et les pertes moyennes sur 14 périodes. Il oscille entre 0 et 100. La formule : `RSI = 100 − 100 / (1 + RS)` où `RS = gain moyen / perte moyenne`. Meridian utilise la version lissée de Wilder.',
          'La lecture classique : RSI au-dessus de **70** = « suracheté », en dessous de **30** = « survendu ». Mais attention au piège : **dans une forte tendance, le RSI peut rester au-dessus de 70 pendant des semaines**. Vendre uniquement parce qu’il dépasse 70 est une erreur fréquente. Le RSI mesure l’élan, pas un plafond.',
          'Les usages plus fins : (1) en tendance haussière, le RSI oscille plutôt entre 40 et 90 ; un repli vers 40-50 est une zone d’achat sur repli. En tendance baissière, 10 à 60. (2) La **divergence** : le prix fait un nouveau sommet mais le RSI un sommet plus bas : l’élan faiblit, un retournement devient possible. Une divergence n’est pas un ordre de vente, c’est un avertissement.',
          'Le RSI se combine toujours avec la structure du prix (support, résistance, tendance), jamais seul.',
        ],
        key: ['70/30 ne sont pas des signaux de vente/achat automatiques.', 'Divergence = avertissement, pas signal.'],
      },
      {
        id: 'macd',
        title: 'Le MACD',
        body: [
          'Le **MACD** (Moving Average Convergence Divergence) = EMA 12 − EMA 26. C’est la distance entre une moyenne rapide et une lente. On y ajoute une **ligne de signal** (EMA 9 du MACD) et un **histogramme** (MACD − signal).',
          'Quand le MACD passe au-dessus de sa ligne de signal, l’élan haussier s’accélère ; en dessous, il faiblit. Quand le MACD traverse la ligne zéro, les moyennes se croisent : tendance qui change. L’histogramme qui rétrécit annonce un essoufflement avant le croisement.',
          'Comme les moyennes mobiles, c’est un indicateur de tendance et d’élan **retardé**. Il est puissant pour mesurer la force d’une tendance, et mauvais en range.',
        ],
      },
      {
        id: 'boll',
        title: 'Bandes de Bollinger, ATR et VWAP',
        body: [
          'Les **bandes de Bollinger** tracent une moyenne mobile (20) et deux bandes à ±2 écarts-types. Elles s’élargissent quand la volatilité augmente et se resserrent quand elle baisse. Un **resserrement (« squeeze »)** précède souvent un mouvement fort, sans dire dans quel sens. Toucher la bande haute n’est pas un signal de vente : en tendance, le prix peut « marcher » le long de la bande.',
          'L’**ATR (Average True Range)** mesure l’amplitude moyenne d’une bougie, en dollars. Si l’ATR d’une action est 2 $, elle bouge typiquement de 2 $ par jour. C’est l’outil de base pour placer un **stop** : un stop à 0,5 ATR sera balayé par le bruit normal ; 1,5 à 2 ATR laisse respirer la position.',
          'Le **VWAP** (prix moyen pondéré par les volumes, recalculé chaque jour) est le prix moyen réellement payé aujourd’hui. Les institutions s’en servent comme référence : au-dessus du VWAP, les acheteurs dominent la journée ; en dessous, les vendeurs. Utile pour le trading intraday.',
        ],
        key: ['ATR = unité de mesure du bruit ; sers-t’en pour placer tes stops.', 'Squeeze Bollinger = volatilité basse, mouvement à venir, direction inconnue.'],
      },
      {
        id: 'piege',
        title: 'Les pièges : surcharge et sur-optimisation',
        body: [
          'Mettre dix indicateurs sur un graphique ne donne pas dix confirmations : la plupart sont dérivés du même prix et disent la même chose (corrélation). Choisis un indicateur de **tendance** (MM), un d’**élan** (RSI ou MACD), un de **volatilité** (ATR), et le **volume**. C’est assez.',
          'La **sur-optimisation** (« curve fitting ») : si tu ajustes les paramètres jusqu’à ce que la stratégie ait gagné dans le passé, tu as mémorisé le bruit, pas trouvé un avantage. Une stratégie qui gagne uniquement avec RSI 13,7 et MM 47 est presque certainement un mirage. Une bonne règle fonctionne avec une famille de paramètres proches, sur plusieurs actions et plusieurs périodes. C’est exactement ce que Warren vérifie avant d’adopter une stratégie (jeux de test séparés, triple confirmation).',
          'Aucun indicateur ne prédit l’avenir : ils décrivent le passé de façon utile. Leur valeur est de t’aider à **définir des règles claires** (quand entrer, où sortir) pour éviter de décider sous l’émotion.',
        ],
      },
    ],
    quiz: [
      { q: 'Le RSI d’une action monte à 82 en pleine tendance haussière. Quelle lecture est la plus prudente ?', options: ['Vendre immédiatement : au-dessus de 70, c’est toujours suracheté', 'Comprendre que le RSI peut rester élevé en forte tendance et regarder la structure du prix', 'Acheter plus, sans stop', 'Ignorer le graphique'], answer: 1, why: 'En forte tendance, un RSI élevé est normal. On confirme avec supports, résistances, volume.' },
      { q: 'Un croisement doré (golden cross) est un signal…', options: ['Avancé : il prédit la hausse', 'En retard : il confirme un mouvement déjà engagé', 'Toujours fiable en range', 'Sans lien avec le prix'], answer: 1, why: 'Les moyennes sont calculées sur le passé : le croisement arrive après le début du mouvement.' },
      { q: 'À quoi sert principalement l’ATR ?', options: ['À prévoir la direction du prix', 'À mesurer le bruit normal pour placer un stop cohérent', 'À calculer le dividende', 'À mesurer le volume'], answer: 1, why: 'L’ATR donne l’amplitude moyenne d’une bougie : un stop trop serré sera touché par le bruit.' },
      { q: 'Une stratégie ne marche qu’avec RSI 13,7 et MM 47 sur une seule action. Le plus probable ?', options: ['C’est une pépite', 'C’est de la sur-optimisation (curve fitting)', 'C’est un signal institutionnel', 'C’est une erreur du courtier'], answer: 1, why: 'Des paramètres ultra-précis qui ne marchent que sur un cas indiquent un ajustement au passé.' },
      { q: 'Un « squeeze » de Bollinger indique…', options: ['Une chute imminente', 'Une hausse imminente', 'Volatilité basse : un mouvement fort peut venir, direction inconnue', 'Un volume record'], answer: 2, why: 'Les bandes se resserrent quand la volatilité est basse ; la sortie peut se faire dans les deux sens.' },
    ],
  },

  /* ================================================================= 4 */
  {
    part: 'Bourse et trading',
    id: 'risque',
    title: 'Gestion du risque et du capital',
    level: 'Intermédiaire',
    minutes: 60,
    intro: 'Ce qui sépare ceux qui durent de ceux qui disparaissent : taille de position, stops, ratio gain/risque, espérance, drawdown.',
    lessons: [
      {
        id: 'asym',
        title: 'Pourquoi les pertes pèsent plus que les gains',
        body: [
          'Une perte de 10 % demande un gain de 11,1 % pour revenir à l’équilibre. Une perte de 50 % demande **+100 %**. Une perte de 90 % demande **+900 %**. Les mathématiques sont asymétriques : plus tu perds, plus la remontée est difficile.',
          'Le premier objectif d’un trader n’est donc pas de gagner beaucoup : c’est de **ne pas être éliminé**. Un capital intact peut profiter de la prochaine opportunité. Un capital divisé par deux doit faire doubler sa mise rien que pour revenir.',
          'La **durée de vie** est l’actif principal : les meilleurs traders survivent à leurs mauvaises séries parce que chaque perte est petite par construction.',
        ],
        key: ['−50 % exige +100 % pour revenir.', 'Survivre d’abord, gagner ensuite.'],
      },
      {
        id: 'taille',
        title: 'La taille de position et le risque par trade',
        body: [
          'La règle la plus répandue : **ne risquer qu’un petit pourcentage du capital par trade**, souvent **0,5 à 2 %**. Ce pourcentage est ce que tu perds si le stop est touché, pas la taille de la position.',
          'La formule : `nombre d’actions = (capital × % risqué) / (prix d’entrée − prix du stop)`. Exemple : capital 10 000 €, risque 1 % = 100 €, entrée 50 $, stop 48 $ (risque 2 $ par action) → 50 actions, soit 2 500 $ de position (25 % du capital), mais une perte maximale de 100 €.',
          'Cette méthode résout le plus gros piège du débutant : investir « tout » sur une idée. Avec un risque de 1 % par trade, il faut perdre **dix fois d’affilée** pour perdre 10 % du capital. Sans cette discipline, deux mauvais trades peuvent suffire.',
          'Place le stop **là où ton idée est invalidée** (sous un support, sous le creux récent, à 1,5–2 ATR) — pas à un montant arbitraire — puis ajuste la **taille** pour que la perte reste dans ton budget de risque. On ne rapproche jamais le stop pour pouvoir acheter plus gros.',
        ],
        tool: 'sizer',
        key: ['Risque par trade : 0,5 à 2 % du capital.', 'Le stop se place selon le graphique, la taille se calcule ensuite.'],
      },
      {
        id: 'rr',
        title: 'Ratio gain/risque et espérance',
        body: [
          'Le **ratio gain/risque** (R:R) compare le gain visé à la perte maximale. Un trade à 100 € de risque pour 300 € de gain visé est à **3 pour 1** (3R). On mesure ses résultats en **R** : un trade perdu au stop = −1R, un gagnant à 2 fois le risque = +2R.',
          'L’**espérance** est le gain moyen par trade : `(taux de réussite × gain moyen) − (taux d’échec × perte moyenne)`. Avec 40 % de trades gagnants à +3R et 60 % de perdants à −1R : `0,4×3 − 0,6×1 = +0,6R` par trade. Une stratégie qui ne gagne que 40 % du temps est rentable si ses gains sont assez grands.',
          'À l’inverse, 80 % de trades gagnants avec +0,3R et des pertes de −2R donnent `0,8×0,3 − 0,2×2 = −0,16R` : perdant malgré un « beau » taux de réussite. Ne regarde **jamais** le taux de réussite seul.',
          'Le **taux de réussite minimal** pour ne rien perdre est `1 / (1 + R:R)` : à 2:1, il suffit de 33 % de trades gagnants ; à 1:1, 50 % ; à 1:2, 67 %.',
        ],
        tool: 'expectancy',
        key: ['Espérance = taux de réussite × gain − taux d’échec × perte.', 'Un bon taux de réussite ne suffit pas.'],
      },
      {
        id: 'dd',
        title: 'Drawdown, diversification et corrélation',
        body: [
          'Le **drawdown** est la baisse entre un sommet du capital et le creux suivant. Un drawdown de 20 % veut dire que ton capital est 20 % sous son plus haut. Le **drawdown maximal** est ton pire épisode ; il détermine si tu tiendras psychologiquement.',
          'La **diversification** consiste à répartir le risque. Mais attention à la **corrélation** : dix valeurs technologiques américaines sont presque une seule position, elles chutent ensemble. Les vraies diversifications combinent des actifs qui réagissent différemment (actions, obligations, or, secteurs défensifs).',
          'Dans les crises, les corrélations **montent vers 1** : tout chute en même temps (mars 2020, 2008). La diversification protège moins qu’on ne croit quand on en a le plus besoin, d’où l’importance du risque par trade et d’une taille de position raisonnable.',
          'Règle pratique : plafonne le risque **cumulé** (toutes positions ouvertes) à 4–6 % du capital, et limite l’exposition à un seul secteur.',
        ],
        key: ['Drawdown : creux vs. sommet du capital.', 'Dans une crise, tout est corrélé.'],
      },
      {
        id: 'recup',
        title: 'Pourquoi les grosses pertes sont si difficiles à rattraper',
        body: [
          'Une perte de 10 % se rattrape avec un gain de 11,1 %. Une perte de 50 % exige un gain de **100 %**. Une perte de 90 % exige +900 %. L’asymétrie est mathématique : après une perte, tu repars d’une base plus petite.',
          'C’est la raison pour laquelle les professionnels fixent d’abord une perte maximale acceptable, avant de chercher le gain. Un gestionnaire qui perd 20 % une année doit gagner 25 % l’année suivante juste pour revenir à zéro.',
        ],
        key: ['Gain nécessaire = 1 ÷ (1 − perte) − 1', '−50 % demande +100 %', 'Protéger le capital passe avant de le faire croître'],
        tool: 'recovery',
      },
      {
        id: 'psy',
        title: 'La psychologie : les erreurs qui coûtent le plus cher',
        body: [
          'Les quatre erreurs classiques : **(1) laisser courir les pertes** (« ça va remonter ») et **couper les gains trop vite** (peur de les perdre) ; **(2) le FOMO** : acheter après une forte hausse par peur de rater ; **(3) le revenge trading** : doubler la mise après une perte pour se refaire ; **(4) la sur-confiance après une série gagnante**, qui pousse à augmenter la taille au pire moment.',
          'Le remède n’est pas la volonté mais les **règles écrites à l’avance** : plan de trade (entrée, stop, objectif, taille), journal de trades, limite de perte quotidienne (par ex. stop de la journée à −3 %). Quand les règles décident, l’émotion n’a plus de prise.',
          'Tiens un **journal** : pour chaque trade, la raison d’entrée, le stop, le résultat en R, et ce que tu as appris. Relire 50 trades apprend plus que 500 heures de vidéos.',
        ],
      },
    ],
    quiz: [
      { q: 'Après une perte de 50 %, quel gain faut-il pour revenir à l’équilibre ?', options: ['+50 %', '+75 %', '+100 %', '+150 %'], answer: 2, why: '50 € deviennent 25 € ; il faut doubler (+100 %) pour retrouver 50 €.' },
      { q: 'Capital 20 000 €, risque 1 %, entrée 100 $, stop 96 $. Combien d’actions (en ignorant le change) ?', options: ['25', '50', '200', '500'], answer: 1, why: 'Risque 200 ; risque par action 4 ; 200 / 4 = 50 actions.' },
      { q: 'Une stratégie gagne 80 % du temps (+0,3R) mais perd −2R sur les 20 % restants. Son espérance est…', options: ['+0,24R', '−0,16R', '+0,64R', 'Nulle'], answer: 1, why: '0,8×0,3 − 0,2×2 = 0,24 − 0,40 = −0,16R : perdante malgré 80 % de réussite.' },
      { q: 'Pourquoi la diversification protège-t-elle moins en pleine crise ?', options: ['Les courtiers ferment', 'Les corrélations montent : tout baisse ensemble', 'Les ETF sont suspendus', 'Les stops ne marchent plus'], answer: 1, why: 'En crise, les actifs deviennent très corrélés.' },
      { q: 'Où placer un stop d’après la méthode présentée ?', options: ['À un montant fixe quel que soit le graphique', 'Là où l’idée est invalidée, puis ajuster la taille', 'Le plus près possible pour acheter plus gros', 'Jamais'], answer: 1, why: 'Le stop dépend de l’invalidation de l’idée ; la taille s’adapte au budget de risque, pas l’inverse.' },
    ],
  },

  /* ================================================================= 5 */
  {
    part: 'Bourse et trading',
    id: 'performance',
    title: 'Mesurer la performance : Sharpe, Sortino, drawdown',
    level: 'Avancé',
    minutes: 50,
    intro: 'Comment juger sérieusement une stratégie : rendement, volatilité, ratios ajustés du risque, et les erreurs de backtest qui trompent.',
    lessons: [
      {
        id: 'base',
        title: 'Rendement, volatilité, CAGR',
        body: [
          'Le **rendement** d’une période est `(valeur finale / valeur initiale) − 1`. Sur plusieurs périodes, on **compose** : +10 % puis −10 % ne donne pas 0 mais −1 % (1,10 × 0,90 = 0,99).',
          'Le **CAGR** (taux de croissance annuel composé) ramène un résultat à un rythme annuel : `CAGR = (valeur finale / valeur initiale)^(1/années) − 1`. 100 000 € devenus 150 000 € en 3 ans = 14,5 % par an.',
          'La **volatilité** est l’écart-type des rendements, annualisée : `volatilité journalière × √252` (252 jours de bourse par an). C’est la mesure standard de l’« agitation » d’un actif : le S&P 500 tourne autour de 15–20 % par an, une action de croissance 30–60 %.',
        ],
      },
      {
        id: 'sharpe',
        title: 'Ratio de Sharpe',
        body: [
          'Le **ratio de Sharpe** mesure le rendement obtenu **par unité de risque** : `Sharpe = (rendement moyen − taux sans risque) / volatilité`, annualisé. Plus il est haut, plus chaque point de volatilité a rapporté de rendement.',
          'Repères (très approximatifs) : en dessous de 0,5, médiocre ; autour de 1, bon ; au-dessus de 2 sur une longue période, exceptionnel (et il faut se méfier : un Sharpe de 3+ sur un backtest est souvent un signe de sur-optimisation).',
          'Sa limite : il pénalise **toute** volatilité, y compris les hausses brutales, qui font plaisir. Deux stratégies avec la même volatilité totale peuvent avoir des profils très différents : l’une avec de grosses hausses, l’autre avec de grosses chutes.',
        ],
      },
      {
        id: 'sortino',
        title: 'Ratio de Sortino : ne punir que les baisses',
        body: [
          'Le **ratio de Sortino** corrige ce défaut du Sharpe en ne comptant que la **volatilité à la baisse** (« downside deviation »). `Sortino = (rendement moyen − rendement minimal acceptable) / déviation baissière`. Seuls les rendements **sous** le seuil (souvent 0) entrent dans le dénominateur : on ne se plaint pas des grosses hausses.',
          'La déviation baissière se calcule ainsi : on prend chaque rendement, on le remplace par 0 s’il est supérieur au seuil, on élève au carré, on fait la moyenne sur **toutes** les observations, puis la racine carrée. Annualise avec `× √252`.',
          'Interprétation : un Sortino bien supérieur au Sharpe signifie que la volatilité vient surtout de hausses (bon signe). Un Sortino proche ou inférieur au Sharpe signifie des baisses marquées. C’est le ratio préféré des gérants qui veulent protéger le capital.',
          'Calcule le tien ci-dessous : l’outil utilise la courbe de capital réelle de ton compte Meridian. Il faut au moins une dizaine de jours de données pour que le résultat ait un sens.',
        ],
        tool: 'perf',
        key: ['Sharpe punit toute volatilité ; Sortino seulement la baissière.', 'Annualiser : × √252.'],
      },
      {
        id: 'ddcalmar',
        title: 'Drawdown maximal, Calmar, profit factor',
        body: [
          'Le **drawdown maximal** est la pire chute entre un sommet et un creux. C’est le chiffre que tu vivras vraiment : un système qui perd 45 % avant de remonter est très difficile à suivre.',
          'Le **ratio de Calmar** = rendement annuel / drawdown maximal. 30 % de rendement avec 15 % de drawdown donne Calmar 2.',
          'Le **profit factor** = somme des gains / somme des pertes (en valeur absolue). Au-dessus de 1, la stratégie est rentable ; 1,5 est solide ; au-dessus de 3 est suspect sur peu de trades.',
          'Le **nombre de trades** compte : 20 trades ne prouvent presque rien (la chance domine). Il en faut plusieurs centaines pour que les statistiques soient crédibles.',
        ],
      },
      {
        id: 'backtest',
        title: 'Les pièges du backtest',
        body: [
          'Un **backtest** applique une règle à des données passées. Les erreurs qui flattent artificiellement les résultats : **(1) le biais d’anticipation** (utiliser une information qui n’était pas connue à la date du trade, par ex. la clôture d’une bougie pour décider à son ouverture) ; **(2) le biais du survivant** (ne tester que les entreprises qui existent encore, en ignorant celles qui ont fait faillite) ; **(3) la sur-optimisation** ; **(4) les frais oubliés** (spread, commissions, glissement).',
          'La méthode saine : séparer les données en un jeu d’**apprentissage** et un jeu de **test jamais vu**. Si la stratégie ne marche que sur le premier, c’est un mirage. Meridian affiche les trades de Warren avec frais inclus et teste ses stratégies sur des symboles et périodes qu’il n’a pas utilisés pour les sélectionner.',
          'Enfin : **un résultat passé n’est pas une promesse**. Les marchés changent de régime (hausse des taux, crise) ; une stratégie peut perdre son avantage. Suis-la en direct, sur compte virtuel d’abord.',
        ],
      },
    ],
    quiz: [
      { q: 'Quelle est la différence essentielle entre Sharpe et Sortino ?', options: ['Sortino utilise le volume', 'Sortino ne compte que la volatilité à la baisse', 'Sharpe ignore le rendement', 'Aucune'], answer: 1, why: 'Le Sortino remplace la volatilité totale par la déviation baissière.' },
      { q: '+10 % puis −10 %, quel résultat net ?', options: ['0 %', '+1 %', '−1 %', '−10 %'], answer: 2, why: '1,10 × 0,90 = 0,99, soit −1 %.' },
      { q: 'Comment annualise-t-on une volatilité calculée sur des rendements journaliers ?', options: ['× 12', '× 252', '× √252', '÷ 252'], answer: 2, why: 'La volatilité croît comme la racine du temps : × √252 pour 252 jours de bourse.' },
      { q: 'Un backtest affiche un Sharpe de 4 sur 15 trades. La conclusion la plus raisonnable ?', options: ['Stratégie exceptionnelle', 'Résultat peu fiable : trop peu de trades, possible sur-optimisation', 'Il faut doubler la taille', 'Le Sharpe est mal calculé par définition'], answer: 1, why: 'Peu de trades et un ratio extrême sont des signaux d’alerte.' },
      { q: 'Qu’est-ce que le biais du survivant ?', options: ['Ne tester que les entreprises encore cotées aujourd’hui', 'Garder une position trop longtemps', 'Vendre trop tôt', 'Utiliser un levier trop élevé'], answer: 0, why: 'Ignorer les entreprises disparues rend les résultats passés trop beaux.' },
    ],
  },

  /* ================================================================= 6 */
  {
    part: 'Macroéconomie',
    id: 'macro',
    title: 'Macroéconomie : comment les marchés réagissent',
    level: 'Intermédiaire',
    minutes: 80,
    intro: 'Inflation, taux, banques centrales, dollar, pétrole, crises : comprendre pourquoi les marchés bougent, avec des cas réels (2008, 2020, 2022).',
    lessons: [
      {
        id: 'indic',
        title: 'Les grands indicateurs économiques',
        body: [
          'Le **PIB** (produit intérieur brut) mesure la richesse produite. Deux trimestres consécutifs de PIB négatif sont la définition courante d’une **récession**. Le marché regarde surtout la **surprise** : un PIB de +2 % alors que +3 % était attendu est une mauvaise nouvelle.',
          'L’**inflation** est la hausse générale des prix. Elle se mesure par l’**IPC / CPI** (indice des prix à la consommation) et, côté Fed, par le **PCE** (dépenses de consommation). L’inflation **cœur** exclut l’énergie et l’alimentation, plus volatiles. Une inflation trop haute pousse les banques centrales à monter les taux.',
          'L’**emploi** : aux États-Unis, le rapport **NFP** (Non-Farm Payrolls, publié le premier vendredi du mois) donne les créations d’emplois et le taux de chômage. Un marché de l’emploi très chaud = risque d’inflation = taux plus hauts plus longtemps. Les **PMI** (enquêtes auprès des directeurs d’achat) anticipent l’activité : au-dessus de 50 = expansion.',
          'La règle d’or : **le marché price les attentes**. Ce qui compte n’est pas un chiffre bon ou mauvais, mais sa **différence avec le consensus**. Le calendrier économique de Meridian affiche prévisions et chiffres réels : repère les écarts et la réaction du prix dans les minutes qui suivent.',
        ],
        key: ['Le marché réagit à la surprise, pas au chiffre.', 'Inflation haute → hausse des taux → pression sur les actions.'],
      },
      {
        id: 'taux',
        title: 'Taux d’intérêt et banques centrales',
        body: [
          'La **Fed** (États-Unis) et la **BCE** (zone euro) fixent un **taux directeur** : le coût de l’argent pour les banques, qui se répercute sur les crédits, l’immobilier, les entreprises. Taux bas = argent bon marché = soutien à l’économie et aux actions ; taux hauts = freinage.',
          'Pourquoi les actions de croissance (tech) souffrent quand les taux montent ? La valeur d’une entreprise est la somme de ses profits futurs **actualisés** : plus le taux d’actualisation monte, moins un profit lointain vaut aujourd’hui. Les entreprises qui promettent des bénéfices dans 10 ans sont les plus pénalisées. À l’inverse, les banques peuvent gagner plus sur l’écart de taux.',
          'Les outils non conventionnels : le **QE** (« assouplissement quantitatif », la banque centrale achète des obligations et injecte des liquidités) soutient les marchés ; le **QT** (réduction du bilan) retire de la liquidité. Les réunions **FOMC** (Fed) et les conférences de presse de la BCE sont parmi les événements les plus volatils de l’année : le ton du discours compte autant que la décision.',
          'La **courbe des taux** compare taux courts (2 ans) et longs (10 ans). Normalement les longs sont plus hauts. Quand les taux courts dépassent les longs (**courbe inversée**), elle a historiquement précédé la plupart des récessions américaines, avec un délai de 6 à 24 mois. C’est un signal d’alerte, pas un chronomètre.',
        ],
        key: ['Taux ↑ : pression sur les valeurs de croissance.', 'Courbe inversée : historiquement signal de récession (avec délai).'],
      },
      {
        id: 'inflation',
        title: 'L’inflation : pourquoi les banques centrales montent les taux',
        body: [
          'L’**inflation** est la hausse générale des prix. Quand elle s’emballe, l’argent perd du pouvoir d’achat. La banque centrale a pour mission de la contenir (la Fed vise environ 2 % par an). Son levier principal : le **taux directeur**. En le montant, elle renchérit le crédit : les ménages empruntent moins, les entreprises investissent moins, la demande ralentit et les prix cessent de monter. C’est efficace mais douloureux : le prix à payer est un ralentissement, voire une récession.',
          'Les effets sur les marchés suivent une chaîne logique. Taux en hausse → les **obligations** existantes (qui paient un coupon plus faible) baissent de prix, d’autant plus que leur maturité est longue → les **actions de croissance** reculent (leurs profits lointains sont actualisés plus lourdement) → le **dollar** a tendance à monter → les entreprises très endettées souffrent.',
          'Attention à l’**inflation réelle** : un rendement obligataire de 8 % avec une inflation de 12 % est un rendement réel de −4 %. C’est ce qui s’est passé dans les années 1970 : les obligations « sûres » ont fait perdre du pouvoir d’achat à leurs détenteurs. Les trois cas suivants (1973-74, 1979-82, 2007-09) montrent la chaîne en action avec des repères historiques.',
        ],
        key: ['Inflation ↑ → banque centrale monte les taux', 'Taux ↑ → obligations ↓, croissance ↓, dollar ↑', 'Rendement réel = rendement nominal − inflation'],
      },
      {
        id: 'cycle',
        title: 'Cycle économique et rotation sectorielle',
        body: [
          'L’économie alterne **expansion, sommet, contraction, creux**. Les secteurs ne réagissent pas de la même façon. En reprise : finance, consommation discrétionnaire, industrie, matériaux, technologie. En fin de cycle : énergie, matériaux. En récession : **défensifs** (santé, consommation de base, services publics) qui résistent mieux car on a toujours besoin de médicaments, de nourriture et d’électricité.',
          'Les marchés **anticipent** : ils chutent avant la récession officielle et repartent **avant** que l’économie ne se redresse. Le pire creux boursier arrive souvent quand les nouvelles économiques sont encore très mauvaises.',
          '**Risk-on / risk-off** : en confiance (risk-on), l’argent va vers les actions, la tech, les petites valeurs. En peur (risk-off), il fuit vers les valeurs refuges : obligations d’État américaines, dollar, or, yen, franc suisse. Observer ces flux (SPY, TLT, GLD, UUP dans Meridian) donne le climat du marché.',
        ],
      },
      {
        id: 'matieres',
        title: 'Dollar, pétrole et or',
        body: [
          'Le **dollar** est la monnaie de réserve mondiale. En crise, il monte (demande de refuge). Un dollar fort pèse sur les multinationales américaines (leurs ventes à l’étranger valent moins en dollars) et sur les matières premières cotées en dollars. L’**EUR/USD** (le prix d’un euro en dollars) reflète l’écart de politique monétaire entre la BCE et la Fed.',
          'Le **pétrole** (WTI, Brent) dépend de l’offre (OPEP+, production américaine) et de la demande (activité mondiale). Une hausse du pétrole alimente l’inflation (transport, énergie) : mauvaise pour la consommation, bonne pour le secteur énergie. Un pétrole qui s’effondre peut signaler une récession mondiale… ou un excès d’offre.',
          'L’**or** est une valeur refuge qui ne verse pas d’intérêt : il se comporte bien quand les **taux réels** (taux − inflation) baissent ou quand la peur monte, et moins bien quand les taux réels montent et que le dollar est fort.',
        ],
      },
      {
        id: 'case08',
        title: 'Cas historique : la crise de 2008',
        body: [
          'Contexte : la bulle immobilière américaine éclate à partir de 2007. Les prêts « subprime » titrisés contaminent les banques du monde entier. En **mars 2008**, Bear Stearns est sauvée in extremis ; le **15 septembre 2008**, **Lehman Brothers** fait faillite : la confiance interbancaire s’effondre, le crédit se fige.',
          'Réaction des marchés : le S&P 500 perd environ **57 %** de son sommet d’octobre 2007 à son creux de **mars 2009**. Le secteur financier est dévasté. Le **pétrole**, monté à environ 147 $ en juillet 2008 sur une demande mondiale forte et la spéculation, s’effondre à environ 33 $ en décembre : la récession détruit la demande. L’**euro**, à un record vers 1,60 $ en juillet 2008, plonge vers 1,25 $ à l’automne : fuite vers le dollar refuge. Les taux directeurs sont ramenés presque à zéro, et la Fed lance le QE.',
          'Leçons : (1) tout est corrélé en crise ; (2) le dollar et les obligations d’État sont des refuges ; (3) le creux de la bourse (mars 2009) a précédé de plusieurs mois la fin officielle de la récession ; (4) les banques centrales réagissent par les taux et le QE, ce qui explique la forte reprise des actions ensuite.',
        ],
        study: {
          title: '2007-2009 : actions, pétrole et euro (repères approximatifs, base 100)',
          from: '2007-10-01',
          to: '2009-12-31',
          approx: true,
          series: [
            { label: 'S&P 500', color: '#7dd3fc', points: [['2007-10-09', 1565], ['2008-03-17', 1276], ['2008-09-12', 1251], ['2008-09-15', 1192], ['2008-10-10', 899], ['2008-11-20', 752], ['2008-12-31', 903], ['2009-03-09', 677], ['2009-06-30', 919], ['2009-12-31', 1115]] },
            { label: 'Pétrole WTI', color: '#f0c35a', points: [['2007-10-09', 82], ['2008-03-17', 107], ['2008-07-11', 145], ['2008-09-15', 95], ['2008-10-10', 77], ['2008-12-19', 34], ['2009-03-09', 47], ['2009-12-31', 79]] },
            { label: 'EUR/USD', color: '#c084fc', points: [['2007-10-09', 1.42], ['2008-03-17', 1.56], ['2008-07-15', 1.6], ['2008-09-15', 1.42], ['2008-10-27', 1.25], ['2008-12-31', 1.4], ['2009-03-09', 1.26], ['2009-12-31', 1.43]] },
          ],
          read: [
            'Les valeurs sont des repères approximatifs arrondis, pas des cotations exactes : la source de données gratuite de Meridian ne remonte pas avant 2016.',
            'À lire : les actions chutent par paliers autour de Lehman (septembre 2008) ; le pétrole s’effondre encore plus fort que les actions ; l’euro baisse (dollar refuge) puis rebondit quand la Fed injecte des liquidités.',
          ],
        },
      },
      {
        id: 'case08infl',
        title: 'Cas historique : 2008, l’inflation pétrolière puis la déflation',
        body: [
          'Au printemps-été 2008, le baril de pétrole atteint environ 145 $ et l’inflation américaine grimpe vers **5,6 %** (juillet 2008) : la Fed hésite, car la crise financière naissante appelle des baisses de taux alors que l’inflation les décourage. Elle finit par choisir la stabilité du système financier.',
          'Après Lehman (septembre), la demande s’effondre : le pétrole chute, l’inflation retombe à zéro fin 2008, puis devient **négative** en 2009 (déflation). Les taux directeurs sont ramenés à quasi zéro, et les rendements des obligations d’État baissent : leurs prix montent. Ici, les obligations ont **protégé** le portefeuille, à l’inverse des années 1970.',
        ],
        study: {
          title: '2007-2009 : inflation, taux de la Fed et actions (repères approximatifs)',
          from: '2007-10-01', to: '2009-12-31', approx: true,
          series: [
            { label: 'Inflation (CPI, % sur un an)', color: '#f0c35a', axis: 'left', points: [['2007-10-01', 3.5], ['2008-01-01', 4.3], ['2008-07-01', 5.6], ['2008-10-01', 3.7], ['2008-12-01', 0.1], ['2009-07-01', -2.1], ['2009-12-01', 2.7]] },
            { label: 'Taux de la Fed (%)', color: '#c084fc', axis: 'left', points: [['2007-10-01', 4.75], ['2008-01-01', 3.0], ['2008-03-17', 2.25], ['2008-04-30', 2.0], ['2008-10-08', 1.5], ['2008-12-16', 0.125], ['2009-12-31', 0.125]] },
            { label: 'S&P 500 (base 100)', color: '#7dd3fc', points: [['2007-10-09', 1565], ['2008-03-17', 1276], ['2008-09-15', 1192], ['2008-11-20', 752], ['2009-03-09', 677], ['2009-12-31', 1115]] },
          ],
          read: ['Observe la courbe jaune (inflation) puis violette (taux) : la Fed baisse ses taux alors que l’inflation est encore haute, signe que le risque financier a pris le dessus.', 'Axe de gauche : pourcentages (inflation, taux). Axe de droite : S&P 500 en base 100.'],
        },
      },
      {
        id: 'case73',
        title: 'Cas historique : 1973-1974, l’inflation explose',
        body: [
          'Début des années 1970 : choc pétrolier de 1973 (l’embargo de l’OPEP quadruple presque le prix du baril), fin du système de Bretton Woods, dépenses publiques élevées. L’inflation américaine passe d’environ **3 %** à plus de **12 %** fin 1974. La Fed monte ses taux autour de 12-13 % en 1974, mais par à-coups et en cédant à la pression politique.',
          'Résultat : le S&P 500 perd environ **48 %** entre janvier 1973 et octobre 1974, l’une des plus grosses baisses d’après-guerre. Les obligations, elles, offrent un rendement nominal qui ne compense pas l’inflation : le rendement **réel** est négatif. C’est la « stagflation » : croissance faible, inflation forte, un cas où ni les actions ni les obligations ne protègent.',
        ],
        study: {
          title: '1972-1975 : inflation, taux de la Fed et S&P 500 (repères approximatifs)',
          from: '1972-12-01', to: '1975-12-31', approx: true,
          series: [
            { label: 'Inflation (CPI, % sur un an)', color: '#f0c35a', axis: 'left', points: [['1972-12-01', 3.4], ['1973-06-01', 6.0], ['1973-12-01', 8.7], ['1974-06-01', 11.1], ['1974-12-01', 12.3], ['1975-06-01', 9.3], ['1975-12-01', 6.9]] },
            { label: 'Taux de la Fed (%)', color: '#c084fc', axis: 'left', points: [['1972-12-01', 5.3], ['1973-06-01', 8.5], ['1973-12-01', 9.9], ['1974-06-01', 11.9], ['1974-12-01', 9.4], ['1975-06-01', 5.4], ['1975-12-01', 5.2]] },
            { label: 'S&P 500 (base 100)', color: '#7dd3fc', points: [['1973-01-11', 120], ['1973-06-01', 105], ['1973-12-01', 97], ['1974-06-01', 93], ['1974-10-03', 62], ['1974-12-01', 68], ['1975-06-01', 95], ['1975-12-01', 90]] },
          ],
          read: ['Regarde l’écart entre la courbe d’inflation et celle des taux : en 1973-74, les taux restent sous l’inflation pendant une grande partie de la période. Les taux **réels** sont négatifs, ce qui explique en partie pourquoi l’inflation a pu s’installer.', 'Le point bas des actions (octobre 1974) arrive quand la Fed relève enfin franchement les taux et que l’inflation commence à plafonner.'],
        },
      },
      {
        id: 'case79',
        title: 'Cas historique : 1979-1982, Volcker et le choc des taux',
        body: [
          'En 1979, Paul Volcker prend la tête de la Fed avec une mission : **briser l’inflation**, quel qu’en soit le coût. Les taux directeurs montent jusqu’à environ **19-20 %** en 1980-81, le rendement du Trésor à 10 ans atteint un pic d’environ **15,8 %** en septembre 1981. Les obligations qui avaient été émises à bas taux perdent une grande part de leur valeur de marché.',
          'L’économie plonge dans une double récession (1980 et 1981-82), le chômage dépasse 10 %. Mais l’inflation retombe de près de 15 % à moins de 4 % en 1982-83. En août 1982, le S&P 500 atteint un plancher d’environ 102 et démarre l’un des plus longs marchés haussiers de l’histoire, porté par la baisse des taux. À l’inverse des années 1970, les **obligations** deviennent alors très attractives : acheter un rendement de 14 % avant son recul a rapporté des gains considérables.',
          'La leçon : **combattre l’inflation fait mal à court terme, mais la maîtriser prépare le cycle suivant**. Et le moment où l’inflation plafonne, puis où les taux cessent de monter, est historiquement un point d’inflexion pour les marchés.',
        ],
        study: {
          title: '1978-1983 : inflation, taux de la Fed, taux à 10 ans et S&P 500 (repères approximatifs)',
          from: '1978-12-01', to: '1983-06-30', approx: true,
          series: [
            { label: 'Inflation (CPI, % sur un an)', color: '#f0c35a', axis: 'left', points: [['1978-12-01', 9.0], ['1979-06-01', 9.6], ['1979-12-01', 13.3], ['1980-03-01', 14.8], ['1980-12-01', 12.5], ['1981-06-01', 9.6], ['1981-12-01', 8.9], ['1982-06-01', 7.1], ['1982-12-01', 3.8], ['1983-06-01', 2.6]] },
            { label: 'Taux de la Fed (%)', color: '#c084fc', axis: 'left', points: [['1978-12-01', 10.0], ['1979-12-01', 13.8], ['1980-03-01', 17.6], ['1980-06-01', 9.5], ['1980-12-01', 18.9], ['1981-06-01', 19.1], ['1981-12-01', 12.4], ['1982-06-01', 14.2], ['1982-12-01', 8.9], ['1983-06-01', 8.8]] },
            { label: 'Rendement du Trésor à 10 ans (%)', color: '#ff6b9a', axis: 'left', points: [['1978-12-01', 9.1], ['1979-12-01', 10.3], ['1980-03-01', 12.7], ['1980-12-01', 12.8], ['1981-09-30', 15.8], ['1981-12-01', 13.7], ['1982-06-01', 14.3], ['1982-12-01', 10.5], ['1983-06-01', 10.9]] },
            { label: 'S&P 500 (base 100)', color: '#7dd3fc', points: [['1978-12-01', 96], ['1979-12-01', 108], ['1980-03-01', 102], ['1980-11-28', 140], ['1981-06-01', 131], ['1981-12-01', 123], ['1982-08-12', 102], ['1982-12-01', 141], ['1983-06-01', 168]] },
          ],
          read: ['Observe le décalage : le pic des taux (1981) arrive avant celui des taux à 10 ans, et bien après le pic d’inflation de 1980. Quand les taux baissent à partir de l’été 1982, les actions décollent.', 'Rappel : quand le rendement d’une obligation monte, son prix baisse. Le pic de rendement de 1981 correspond donc au point bas du prix des obligations longues.'],
        },
      },
      {
        id: 'case20',
        title: 'Cas historique : le krach du Covid (2020)',
        body: [
          'En février-mars 2020, la pandémie provoque un arrêt brutal de l’économie. Le S&P 500 perd environ **34 %** en un peu plus d’un mois (du 19 février au 23 mars), la baisse la plus rapide de l’histoire pour un tel niveau. La volatilité explose, les corrélations montent à 1 : même l’or et les obligations ont brièvement vendu dans la ruée vers le cash.',
          'Le **pétrole** s’effondre : demande écrasée par le confinement et guerre des prix entre Russie et Arabie saoudite. Le **20 avril 2020**, le contrat WTI de mai a clôturé **négatif** (environ −37 $) : les détenteurs de contrats devaient prendre livraison sans espace de stockage. Un cas d’école de **microstructure** (les ETF pétrole ont dû changer d’échéance).',
          'La réponse : la Fed baisse ses taux à zéro et relance un QE massif, les États votent des plans de soutien. Les actions rebondissent en V : nouveau record dès août 2020. Les valeurs technologiques, favorisées par le télétravail et des taux bas, surperforment ; le pétrole et la finance sont à la traîne.',
        ],
        study: {
          title: '2020 : actions, obligations, or, pétrole, dollar (base 100 au 1er janvier)',
          from: '2020-01-02',
          to: '2020-12-31',
          series: [
            { label: 'SPY (actions US)', color: '#7dd3fc', symbol: 'SPY' },
            { label: 'TLT (obligations longues)', color: '#2fe0a5', symbol: 'TLT' },
            { label: 'GLD (or)', color: '#f0c35a', symbol: 'GLD' },
            { label: 'USO (pétrole)', color: '#ff6b9a', symbol: 'USO' },
            { label: 'UUP (dollar)', color: '#c084fc', symbol: 'UUP' },
          ],
          read: [
            'Observe mars : les actions chutent, le pétrole plonge davantage, le dollar monte (refuge). Les obligations longues et l’or hésitent brièvement avant de repartir une fois la Fed intervenue.',
            'Les ETF pétrole (USO) ne reproduisent pas parfaitement le prix du baril : ils détiennent des contrats à terme, d’où des écarts. Un bon rappel qu’un instrument n’est pas toujours l’actif qu’il suit.',
          ],
        },
      },
      {
        id: 'case22',
        title: 'Cas historique : l’inflation et la remontée des taux (2022)',
        body: [
          'Après la relance de 2020-2021 et la guerre en Ukraine (février 2022), l’inflation atteint des niveaux inédits depuis 40 ans aux États-Unis et en Europe. La Fed relève ses taux de près de 0 % à plus de 4 % en un an, le cycle de resserrement le plus rapide depuis les années 1980. La BCE suit plus tard.',
          'Conséquences : le S&P 500 perd environ **25 %** entre son sommet de janvier et son creux d’octobre (près de −19 % sur l’année civile) et le Nasdaq davantage (les valeurs de croissance, dont la valeur dépend de profits lointains, souffrent des taux plus hauts). Particularité de 2022 : les **obligations ont chuté en même temps que les actions** (le portefeuille classique 60/40 a connu l’une de ses pires années), parce que la cause commune était la hausse des taux. Seuls le **dollar** et l’**énergie** ont fortement progressé.',
          'Leçon : la corrélation actions/obligations **n’est pas fixe**. Quand le moteur principal est l’inflation, elles baissent ensemble ; quand c’est la peur de récession, les obligations montent quand les actions chutent.',
        ],
        study: {
          title: '2022 : actions, obligations longues, dollar, énergie (base 100)',
          from: '2022-01-03',
          to: '2022-12-30',
          series: [
            { label: 'SPY (actions US)', color: '#7dd3fc', symbol: 'SPY' },
            { label: 'QQQ (Nasdaq 100)', color: '#2fe0a5', symbol: 'QQQ' },
            { label: 'TLT (obligations longues)', color: '#f0c35a', symbol: 'TLT' },
            { label: 'UUP (dollar)', color: '#c084fc', symbol: 'UUP' },
            { label: 'XLE (énergie)', color: '#ff6b9a', symbol: 'XLE' },
          ],
          read: [
            'Compare la chute de TLT à celle des actions : en 2022, les obligations n’ont pas protégé le portefeuille.',
            'Observe la divergence : XLE (énergie) et UUP (dollar) montent pendant que le reste baisse. C’est la rotation sectorielle en action.',
          ],
        },
      },
    ],
    quiz: [
      { q: 'Un chiffre de PIB est bon en absolu mais inférieur au consensus. En général, le marché…', options: ['Monte, car c’est bon', 'Réagit à la surprise négative et peut baisser', 'Ne réagit jamais', 'Ferme'], answer: 1, why: 'Le marché price les attentes : la surprise compte plus que le chiffre.' },
      { q: 'Pourquoi la tech souffre-t-elle quand les taux montent ?', options: ['Parce qu’elle ne paie pas d’impôts', 'Parce que ses profits lointains sont davantage actualisés', 'Parce que les ordinateurs coûtent plus cher', 'Elle ne souffre jamais'], answer: 1, why: 'Un taux d’actualisation plus haut réduit la valeur présente des profits futurs lointains.' },
      { q: 'Que signifie une courbe des taux inversée ?', options: ['Les taux courts dépassent les taux longs', 'Les taux longs sont à zéro', 'Les taux sont négatifs', 'La Fed a stoppé les taux'], answer: 0, why: 'Courbe inversée : taux courts > taux longs ; historiquement un signal de récession à venir.' },
      { q: 'En 2022, qu’est-ce qui a rendu la diversification actions/obligations moins efficace ?', options: ['Les obligations sont interdites', 'La hausse des taux a fait baisser actions et obligations ensemble', 'Le pétrole a baissé', 'Le dollar a chuté'], answer: 1, why: 'Quand l’inflation et les taux dominent, actions et obligations baissent ensemble.' },
      { q: 'Quelles valeurs sont dites défensives ?', options: ['Tech et semi-conducteurs', 'Santé, consommation de base, services publics', 'Crypto et petites valeurs', 'Compagnies aériennes'], answer: 1, why: 'Les besoins de base (soins, alimentation, électricité) restent stables en récession.' },
      { q: 'Lors de la crise de 2008, que s’est-il passé juste après la faillite de Lehman (septembre 2008) ?', options: ['Les actions se sont stabilisées durablement', 'Chute marquée des actions et du pétrole, dollar refuge', 'Le pétrole a doublé', 'Les taux ont fortement monté'], answer: 1, why: 'Lehman a déclenché la panique : actions et pétrole ont plongé, le dollar a servi de refuge, les taux ont été baissés.' },
    ],
  },
  /* ================================================================= 7 */
  {
    part: 'Analyse d’entreprise',
    id: 'fonda',
    title: 'Analyse fondamentale : valoriser une entreprise',
    level: 'Intermédiaire',
    minutes: 60,
    intro: 'Lire les résultats d’une entreprise, comprendre les ratios (PER, marges, dette) et savoir ce que le prix « intègre » déjà.',
    lessons: [
      {
        id: 'etats',
        title: 'Les trois états financiers',
        body: [
          'Une entreprise cotée publie trois documents. Le **compte de résultat** dit ce qu’elle a gagné sur une période : chiffre d’affaires, moins les coûts, égale bénéfice net. Le **bilan** est une photo à une date : ce qu’elle possède (actifs) et ce qu’elle doit (dettes), la différence étant les capitaux propres. Le **tableau de flux de trésorerie** montre l’argent réellement entré et sorti.',
          'Un bénéfice peut être embelli par des conventions comptables ; la trésorerie est beaucoup plus difficile à truquer. Une entreprise qui affiche des bénéfices mais dont la trésorerie opérationnelle est durablement négative mérite des questions.',
        ],
        key: ['Résultat = performance sur une période', 'Bilan = photo du patrimoine', 'Flux de trésorerie = argent réel'],
      },
      {
        id: 'ratios',
        title: 'PER, marges, dette : les ratios essentiels',
        body: [
          'Le **BPA** (bénéfice par action) est le bénéfice net divisé par le nombre d’actions. Le **PER** (price-to-earnings) est `prix ÷ BPA` : combien tu paies pour 1 $ de bénéfice annuel. Un PER de 20 signifie 20 ans de bénéfices actuels pour « rembourser » le prix. Il n’y a pas de bon PER absolu : une entreprise en forte croissance justifie un PER plus élevé qu’une entreprise stable.',
          'La **marge nette** (`bénéfice ÷ chiffre d’affaires`) mesure ce qu’il reste de chaque dollar vendu. Compare toujours à des entreprises du même secteur : 3 % est normal en grande distribution, faible pour un logiciel.',
          'Le ratio **dette nette / résultat d’exploitation** indique en combien d’années l’entreprise rembourserait sa dette. Au-delà de 3 à 4 ans dans un secteur cyclique, la dette devient un risque quand les taux montent (voir le module Macro).',
        ],
        key: ['PER = prix ÷ bénéfice par action', 'Comparer dans le même secteur', 'Dette élevée + taux en hausse = risque'],
      },
      {
        id: 'lireres',
        title: 'Lire une publication de résultats pas à pas',
        body: [
          'Une publication trimestrielle contient quatre informations à lire **dans cet ordre** : (1) le **bénéfice par action** comparé au consensus, (2) le **chiffre d’affaires** comparé au consensus, (3) les **marges** (la rentabilité s’améliore-t-elle ?), (4) la **prévision** pour la suite (guidance). C’est généralement la guidance qui décide de la réaction du cours.',
          'Une réaction typique : bénéfice et chiffre d’affaires supérieurs mais guidance en dessous des attentes = le cours baisse souvent. Résultats en dessous mais guidance relevée = il peut monter. Utilise le simulateur ci-dessous pour tester des combinaisons.',
          'Attention aux **bénéfices ajustés** : beaucoup d’entreprises excluent certains coûts (rémunération en actions, restructurations). Compare toujours avec le bénéfice publié selon les normes comptables.',
        ],
        key: ['Ordre de lecture : BPA, chiffre d’affaires, marges, guidance', 'La guidance décide souvent de la réaction', 'Se méfier des bénéfices « ajustés »'],
        tool: 'earnings',
      },
      {
        id: 'surprise',
        title: 'Résultats trimestriels : la surprise compte, pas le chiffre',
        body: [
          'Quatre fois par an, les entreprises publient leurs résultats. Les analystes ont un **consensus** (BPA et chiffre d’affaires attendus). Si le résultat dépasse le consensus, c’est un « beat » ; en dessous, un « miss ».',
          'Le cours bouge sur l’**écart aux attentes** et sur les **prévisions** (guidance) pour les trimestres suivants, pas sur le chiffre brut. Une entreprise peut gagner plus que l’an dernier et chuter de 10 % parce que le marché en attendait davantage. Les écarts de prix le lendemain d’une publication sont souvent violents : réduis ta taille de position (module Risque) avant une publication.',
          'Le Briefing de Meridian liste les publications des prochaines 36 heures quand la clé de données est configurée.',
        ],
        key: ['Beat/miss = écart au consensus', 'La guidance pèse autant que le résultat', 'Risque de gap : réduire la taille'],
      },
      {
        id: 'scenario',
        title: 'Construire un scénario de valorisation',
        body: [
          'Une valorisation simple : estime le bénéfice par action dans 5 ans (BPA actuel × croissance), applique un PER raisonnable pour ce type d’entreprise, et tu obtiens un prix théorique. Compare-le au prix actuel : le rendement annuel implicite te dit ce que le marché te « paie » pour prendre le risque.',
          'La leçon principale : le résultat dépend de **hypothèses** (croissance, PER futur). Fais varier chacune : si l’investissement n’est rentable que dans un seul scénario optimiste, la marge de sécurité est mince. C’est la logique de la « marge de sécurité » de l’investissement de valeur.',
        ],
        key: ['Prix théorique = BPA futur × PER raisonnable', 'Teste plusieurs scénarios', 'Marge de sécurité = ne pas dépendre d’un seul scénario'],
        tool: 'valuation',
      },
    ],
    quiz: [
      { q: 'Une action cote 60 $ et le bénéfice par action annuel est de 3 $. Quel est le PER ?', options: ['5', '20', '180', '0,05'], answer: 1, why: 'PER = 60 ÷ 3 = 20.' },
      { q: 'Quel document montre l’argent réellement entré et sorti ?', options: ['Le bilan', 'Le compte de résultat', 'Le tableau de flux de trésorerie', 'Le prospectus'], answer: 2, why: 'Le tableau de flux de trésorerie suit la trésorerie réelle.' },
      { q: 'Une entreprise publie un bénéfice en hausse mais inférieur au consensus. Le cours peut…', options: ['Forcément monter', 'Baisser, car la surprise est négative', 'Rester figé par la loi', 'Être suspendu'], answer: 1, why: 'Le marché réagit à l’écart avec les attentes.' },
      { q: 'Pourquoi comparer une marge nette à des entreprises du même secteur ?', options: ['Les marges normales varient beaucoup selon les secteurs', 'C’est obligatoire', 'Pour payer moins d’impôts', 'Les marges sont toutes identiques'], answer: 0, why: 'Une marge de 3 % est normale en distribution et faible en logiciel.' },
    ],
  },
  /* ================================================================= 8 */
  {
    part: 'Portefeuille et produits',
    id: 'options',
    title: 'Options : comprendre avant d’utiliser',
    level: 'Avancé',
    minutes: 50,
    intro: 'Calls, puts, prime, levier et risques. Module de compréhension uniquement : Meridian ne permet pas de trader des options.',
    lessons: [
      {
        id: 'bases-opt',
        title: 'Call, put, prime, échéance',
        body: [
          'Une **option** est un contrat qui donne le **droit** (pas l’obligation) d’acheter ou de vendre un actif à un prix fixé (le **strike**) avant une date (l’**échéance**). Un **call** donne le droit d’acheter, un **put** le droit de vendre.',
          'L’acheteur paie une **prime** au vendeur. Sur les options actions américaines, un contrat porte généralement sur 100 actions. Si tu achètes un call strike 100 pour une prime de 3 $, ton coût maximal est 3 × 100 = 300 $, et tu gagnes si l’action dépasse 103 à l’échéance (strike + prime).',
          'Si l’option n’a aucune valeur à l’échéance, la prime est perdue en totalité. C’est ce qui fait la différence avec une action, qui garde une valeur tant que l’entreprise existe.',
        ],
        key: ['Call = droit d’acheter, put = droit de vendre', 'Perte maximale de l’acheteur = la prime', 'Point mort d’un call = strike + prime'],
      },
      {
        id: 'risque-opt',
        title: 'Levier, temps et volatilité',
        body: [
          'Les options offrent un **levier** : une petite prime expose à un mouvement important du sous-jacent. Mais le levier agit dans les deux sens sur le pourcentage : perdre 100 % de la prime est fréquent.',
          'Le **temps** joue contre l’acheteur : la valeur d’une option perd de la valeur chaque jour (le **theta**) même si le cours ne bouge pas. La **volatilité implicite** reflète l’agitation anticipée : avant une publication de résultats, elle gonfle les primes, puis s’effondre après (« volatility crush »), si bien qu’on peut avoir raison sur la direction et perdre quand même.',
          'Le **vendeur** d’un call non couvert s’expose à une perte théoriquement illimitée. Pour cette raison, les courtiers réservent ces stratégies à des clients avertis. Beaucoup de débutants perdent leur capital en options : comprends avant d’utiliser, et ne dépasse jamais ce que tu peux perdre en entier.',
        ],
        key: ['Le temps (theta) joue contre l’acheteur', 'Volatility crush après les résultats', 'Vente non couverte = risque illimité'],
      },
      {
        id: 'payoff',
        title: 'Lire un diagramme de gain et de perte',
        body: [
          'Le **diagramme de payoff** montre ton résultat à l’échéance selon le cours du sous-jacent. Pour un call acheté : une perte plate égale à la prime sous le strike, puis un gain qui augmente au-dessus du point mort. Pour un call vendu, c’est l’inverse : le gain est plafonné à la prime et la perte grandit avec la hausse.',
          'Joue avec le simulateur : change le type, l’achat ou la vente, le strike et la prime. Observe où se situe le point mort et si la perte maximale est limitée ou non.',
        ],
        key: ['Achat d’option : perte limitée à la prime', 'Vente nue : gain plafonné, perte potentiellement énorme', 'Le point mort inclut toujours la prime'],
        tool: 'payoff',
      },
    ],
    quiz: [
      { q: 'Un call strike 50 acheté 2 $. À l’échéance l’action vaut 49 $. Résultat ?', options: ['Gain de 1 $', 'Perte de la prime de 2 $ par action', 'Perte illimitée', 'Gain de 49 $'], answer: 1, why: 'Sous le strike, le call expire sans valeur : l’acheteur perd la prime.' },
      { q: 'Quel est le point mort d’un call strike 100 acheté 3 $ ?', options: ['97 $', '100 $', '103 $', '300 $'], answer: 2, why: 'Strike + prime = 103 $ (hors frais).' },
      { q: 'Que fait le temps à la valeur d’une option achetée, toutes choses égales ?', options: ['Elle augmente', 'Elle diminue (theta)', 'Elle ne change pas', 'Elle double'], answer: 1, why: 'La valeur temps s’érode jusqu’à l’échéance.' },
      { q: 'Pourquoi peut-on perdre en ayant raison sur la direction après des résultats ?', options: ['Interdit par la loi', 'La volatilité implicite s’effondre après l’annonce', 'Les options sont gratuites', 'Le strike change'], answer: 1, why: 'Le « volatility crush » réduit la prime même si le cours bouge dans le bon sens.' },
    ],
  },
  /* ================================================================= 9 */
  {
    part: 'Portefeuille et produits',
    id: 'portefeuille',
    title: 'Construire un portefeuille : diversification, ETF et durée',
    level: 'Débutant',
    minutes: 55,
    intro: 'Comment répartir son argent, pourquoi un ETF suffit souvent, et ce que le temps change vraiment (intérêts composés).',
    lessons: [
      {
        id: 'diversifier',
        title: 'Ne pas mettre tous ses œufs dans le même panier',
        body: [
          'La **diversification** consiste à répartir son capital sur des actifs qui ne réagissent pas tous de la même façon : plusieurs entreprises, plusieurs secteurs, plusieurs régions, plusieurs types d’actifs (actions, obligations, or). Le but n’est pas de gagner plus, c’est de **réduire le risque sans réduire proportionnellement le rendement attendu**.',
          'Le risque d’une seule entreprise (faillite, scandale, produit raté) est un risque **spécifique** : il peut être presque éliminé en détenant une trentaine de valeurs bien réparties. Le risque du marché entier (récession, krach) est un risque **systématique** : la diversification ne l’enlève pas, seule la répartition entre actions, obligations et liquidités l’atténue.',
          'Attention à la fausse diversification : dix valeurs technologiques américaines forment presque un seul pari. Regarde la **corrélation** : deux actifs qui montent et baissent ensemble ne se protègent pas.',
        ],
        key: ['Diversifier réduit le risque spécifique', 'Le risque de marché reste', 'Dix actions du même secteur ≠ diversification'],
      },
      {
        id: 'etf',
        title: 'ETF et fonds indiciels',
        body: [
          'Un **ETF** (Exchange Traded Fund) est un panier d’actions négocié en bourse comme une action. Un ETF sur le S&P 500 (par exemple SPY dans Meridian) te donne en un seul achat une part des 500 plus grandes entreprises américaines. Les frais annuels sont faibles (souvent 0,03 % à 0,5 %) comparés à ceux d’un fonds géré activement (1 à 2 %).',
          'Une étude réaliste : sur de longues périodes, une majorité de fonds gérés activement font moins bien que leur indice une fois les frais déduits. C’est pourquoi beaucoup de particuliers investissent simplement via des ETF diversifiés et régulièrement.',
          'Meridian est un **simulateur** : tu peux tester ces idées avec SPY, QQQ, TLT (obligations) ou GLD (or) sans argent réel.',
        ],
        key: ['ETF = panier d’actions en un achat', 'Les frais s’accumulent sur des décennies', 'Tester en simulation avant de décider'],
      },
      {
        id: 'compose',
        title: 'Le temps et les intérêts composés',
        body: [
          'Les **intérêts composés** signifient que les gains génèrent à leur tour des gains. 1 000 € à 7 % par an deviennent environ 3 870 € après 20 ans sans rien ajouter, et bien plus avec des versements mensuels. Le temps compte plus que la taille du capital de départ : commencer dix ans plus tôt pèse davantage que doubler le versement.',
          'Le même mécanisme joue contre toi avec les frais : 1,5 % de frais par an sur 30 ans retire environ un tiers du capital final comparé à des frais de 0,2 %. Teste-le avec le simulateur en changeant le rendement de 7 % à 5,5 %.',
          'Rappel d’honnêteté : 7 % par an est une hypothèse de long terme, jamais une garantie. Certaines décennies ont rapporté beaucoup moins.',
        ],
        key: ['Le temps est le levier le plus puissant', 'Les frais composent aussi, contre toi', 'Un rendement moyen n’est pas une promesse'],
        tool: 'compound',
      },
    ],
    quiz: [
      { q: 'Quel type de risque la diversification réduit-elle le mieux ?', options: ['Le risque d’un krach général', 'Le risque propre à une entreprise', 'L’inflation', 'Les frais de courtage'], answer: 1, why: 'Le risque spécifique disparaît presque avec un portefeuille bien réparti ; le risque de marché reste.' },
      { q: 'Dix actions technologiques américaines forment…', options: ['Une diversification parfaite', 'Un portefeuille peu diversifié, car elles sont très corrélées', 'Un portefeuille sans risque', 'Un ETF'], answer: 1, why: 'Elles réagissent aux mêmes facteurs : la corrélation est élevée.' },
      { q: 'Qu’est-ce qu’un ETF ?', options: ['Une dette d’État', 'Un panier de titres négocié en bourse', 'Un compte bancaire', 'Un produit garanti'], answer: 1, why: 'Un ETF réplique un indice ou un panier et s’échange comme une action.' },
      { q: 'Pourquoi les frais annuels d’un fonds comptent-ils beaucoup sur 30 ans ?', options: ['Ils sont fixes', 'Ils se composent et réduisent le capital final', 'Ils sont remboursés', 'Ils sont déductibles de tout'], answer: 1, why: 'Chaque année de frais réduit la base sur laquelle les intérêts composés s’appliquent.' },
    ],
  },
  /* ================================================================= 10 */
  {
    part: 'Microéconomie',
    id: 'micro',
    title: 'Micro-économie : offre, demande et entreprises',
    level: 'Intermédiaire',
    minutes: 50,
    intro: 'Comment se forment les prix, pourquoi certaines entreprises dominent leur marché, et comment lire un secteur.',
    lessons: [
      {
        id: 'offredemande',
        title: 'Offre, demande, élasticité',
        body: [
          'Quand le prix d’un bien monte, les acheteurs en veulent moins (**demande**) et les producteurs en proposent plus (**offre**). Le prix d’équilibre est celui où les deux se croisent. Un choc (une mauvaise récolte, un nouveau téléphone) déplace l’une des courbes et change le prix.',
          'L’**élasticité** mesure la sensibilité de la demande au prix. Une demande inélastique (essence, médicaments) baisse peu quand le prix monte : l’entreprise peut augmenter ses tarifs sans perdre beaucoup de clients. Une demande élastique (vêtements de mode, voyages) réagit fortement.',
          'En bourse, une entreprise capable d’augmenter ses prix sans perdre de clients (**pouvoir de fixation des prix**) protège ses marges quand l’inflation monte. C’est un critère de qualité recherché.',
        ],
        key: ['Prix d’équilibre = croisement offre/demande', 'Demande inélastique = pouvoir de prix', 'Pouvoir de prix = marges protégées en cas d’inflation'],
      },
      {
        id: 'concurrence',
        title: 'Concurrence, avantage durable et secteurs',
        body: [
          'Dans un marché très concurrentiel, les marges tendent vers zéro : tout profit attire de nouveaux entrants. Une entreprise qui conserve des marges élevées pendant des années possède un **avantage concurrentiel durable** (un « fossé » ou *moat*) : une marque, un effet de réseau, des coûts plus bas par l’échelle, des brevets, ou des coûts de changement pour les clients.',
          'Les secteurs diffèrent : les logiciels ont peu de coûts variables et de fortes marges ; la distribution a de faibles marges et des volumes énormes ; les banques dépendent de la courbe des taux (voir Macro). Compare une entreprise à ses concurrents directs, jamais à tout le marché.',
          'Regarde le **secteur** de chaque action dans Meridian (onglet Briefing : tuiles de secteurs) pour voir quels secteurs mènent ou reculent et pourquoi : taux, matières premières, consommation.',
        ],
        key: ['Marges durablement élevées = avantage concurrentiel', 'Comparer dans le même secteur', 'Chaque secteur a ses moteurs propres'],
      },
      {
        id: 'structures',
        title: 'Monopole, oligopole, concurrence : quatre structures de marché',
        body: [
          'En **concurrence parfaite** (beaucoup de petits producteurs, produit identique), personne n’a de pouvoir sur le prix : les marges tendent vers zéro. En **monopole** (un seul vendeur), le prix et les marges sont élevés, ce qui attire les régulateurs. En **oligopole** (quelques géants, comme les compagnies aériennes, les opérateurs télécoms ou les fabricants de processeurs), les entreprises évitent souvent la guerre des prix et surveillent leurs concurrents. En **concurrence monopolistique** (restauration, mode), les produits sont différenciés par la marque.',
          'Pour un investisseur : plus une entreprise est protégée de la concurrence (barrières à l’entrée : capital, brevets, effet de réseau, licences), plus ses marges sont durables, mais plus elle est exposée au **risque réglementaire**. Un secteur avec peu de barrières voit ses marges s’éroder dès que les profits attirent des entrants.',
          'Exercice : choisis trois actions du Briefing (secteurs différents) et demande-toi : combien de concurrents directs ? Quelles barrières à l’entrée ? Qui fixe le prix ?',
        ],
        key: ['Barrières à l’entrée = marges durables', 'Oligopole : les concurrents s’observent', 'Fort pouvoir de marché = risque réglementaire'],
      },
    ],
    quiz: [
      { q: 'Que signifie une demande inélastique ?', options: ['Elle disparaît', 'Elle baisse peu quand le prix monte', 'Elle double quand le prix monte', 'Elle est interdite'], answer: 1, why: 'Les acheteurs restent même si le prix monte (produits de nécessité).' },
      { q: 'Un « moat » désigne…', options: ['Un type d’ordre', 'Un avantage concurrentiel durable', 'Une dette', 'Un indice'], answer: 1, why: 'Marque, réseau, coûts bas ou brevets protègent les marges.' },
      { q: 'Pourquoi le pouvoir de fixation des prix est-il précieux en période d’inflation ?', options: ['Il supprime les impôts', 'L’entreprise peut répercuter la hausse des coûts sans perdre de clients', 'Il baisse les taux', 'Il augmente le nombre d’actions'], answer: 1, why: 'Elle protège ses marges quand ses coûts augmentent.' },
    ],
  },
  /* ================================================================= 11 */
  {
    part: 'Trading algorithmique',
    id: 'algo',
    title: 'Trading algorithmique : tester une idée sans se tromper',
    level: 'Avancé',
    minutes: 60,
    intro: 'Comment transformer une idée en règles, la tester honnêtement et repérer les pièges (surapprentissage, biais). Pratique directe avec le constructeur de stratégies de Meridian.',
    lessons: [
      {
        id: 'regles',
        title: 'Une stratégie, ce sont des règles sans ambiguïté',
        body: [
          'Une stratégie algorithmique tient en quatre éléments : **quand entrer**, **quand sortir**, **combien risquer** et **sur quoi**. Chaque règle doit être mesurable : « acheter quand ça monte » n’est pas une règle ; « acheter quand la clôture croise au-dessus de la moyenne mobile 50 » en est une.',
          'Un bon test est aussi **réaliste** : signal calculé à la clôture, exécution à l’ouverture suivante, frais et glissement (slippage) inclus, pas d’effet de levier caché. Les backtests flatteurs oublient souvent ces coûts.',
          'Essaie dans l’onglet Stratégies (menu Warren) : choisis un modèle, modifie une règle, regarde l’impact sur le résultat.',
        ],
        key: ['Quatre éléments : entrée, sortie, risque, univers', 'Règles mesurables', 'Frais et glissement obligatoires'],
      },
      {
        id: 'surapprentissage',
        title: 'Le piège du surapprentissage',
        body: [
          'Si tu testes cent variantes d’une stratégie sur les mêmes données, l’une d’elles paraîtra excellente **par hasard**. C’est le **surapprentissage** (overfitting) : la stratégie épouse le bruit du passé et échoue ensuite. Plus tu as de paramètres, plus le risque augmente.',
          'Les défenses : séparer les données en **apprentissage** et **test** (comme le fait le constructeur Meridian : 70 % / 30 %), vérifier que la stratégie marche sur **plusieurs actifs** et plusieurs périodes, préférer les règles simples, et se méfier d’un Sharpe trop beau (au-dessus de 3 sur un backtest, c’est suspect).',
          'L’Arène de Meridian applique cette logique : le score de robustesse récompense la performance sur des données non vues, pas la performance maximale.',
        ],
        key: ['Beaucoup d’essais = résultats chanceux', 'Séparer apprentissage et test', 'Résultat trop beau = suspect'],
      },
      {
        id: 'biais',
        title: 'Les biais qui faussent un backtest',
        body: [
          'Le **biais d’anticipation** (look-ahead) : utiliser une information qui n’était pas connue à la date du signal. Le **biais du survivant** : tester seulement les entreprises encore cotées aujourd’hui, en ignorant celles qui ont fait faillite. Le **biais de sélection** : ne montrer que la meilleure période.',
          'Meridian limite le premier par construction (signal à la clôture, exécution à l’ouverture suivante) mais pas le deuxième : la liste d’actions disponible est celle d’aujourd’hui. Considère donc tout résultat comme indicatif, jamais comme une promesse.',
          'Dernier réflexe : demande-toi **pourquoi** la stratégie devrait fonctionner. Sans explication économique ou comportementale plausible (une prime de risque, une réaction excessive des investisseurs), un motif trouvé dans les chiffres est probablement du hasard.',
        ],
        key: ['Look-ahead, survivant, sélection', 'Toujours chercher le « pourquoi »', 'Backtest = indice, pas preuve'],
      },
    ],
    quiz: [
      { q: 'Laquelle de ces phrases est une règle de trading mesurable ?', options: ['Acheter quand ça semble monter', 'Acheter quand la clôture dépasse la moyenne mobile 50', 'Acheter les bonnes entreprises', 'Vendre au bon moment'], answer: 1, why: 'Une règle doit pouvoir être calculée sans interprétation.' },
      { q: 'Qu’est-ce que le surapprentissage ?', options: ['Trop de trades gagnants', 'Une stratégie qui épouse le bruit du passé et échoue ensuite', 'Un type d’ordre', 'Un bon Sharpe'], answer: 1, why: 'Elle est ajustée au passé au point de perdre toute capacité de généralisation.' },
      { q: 'Pourquoi séparer apprentissage et test ?', options: ['Pour payer moins de frais', 'Pour mesurer la stratégie sur des données qu’elle n’a pas vues', 'Pour doubler le capital', 'C’est obligatoire par la loi'], answer: 1, why: 'Le test non vu est le meilleur indice de robustesse.' },
      { q: 'Le biais du survivant, c’est…', options: ['Ne tester que les entreprises encore cotées', 'Vendre trop tôt', 'Utiliser un stop', 'Acheter une obligation'], answer: 0, why: 'Les entreprises disparues manquent à l’échantillon, ce qui embellit les résultats.' },
    ],
  },
];

import { MARCHE_MODULES } from './academyMarche';
import { ENTREPRISE_MODULES } from './academyEntreprise';
import { MACRO_MODULES } from './academyMacro';
export const MODULES: Module[] = [...BASE_MODULES, ...MARCHE_MODULES, ...ENTREPRISE_MODULES, ...MACRO_MODULES];