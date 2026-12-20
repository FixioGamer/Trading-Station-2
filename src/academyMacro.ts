/* Cursus « Macro et géopolitique » de l'Académie Meridian.
   Contenu pédagogique original. Les chiffres historiques sont des ordres de grandeur. Rien ici n'est un conseil d'investissement. */
import type { Module } from './academyData';

export const MACRO_MODULES: Module[] = [
  /* ============================ BANQUES CENTRALES ============================ */
  {
    part: 'Macro et géopolitique',
    id: 'banques-centrales',
    title: 'Banques centrales et politique monétaire',
    level: 'Avancé',
    minutes: 55,
    intro: "Les banques centrales fixent le prix de l'argent et influencent tous les autres prix : obligations, actions, devises, immobilier. Comprendre leurs objectifs, leurs outils et leurs limites est la clé pour lire les marchés.",
    lessons: [
      {
        id: 'bc-mandat',
        title: 'Mandats, indépendance et outils',
        body: [
          "Une **banque centrale** émet la monnaie, supervise le système bancaire et conduit la **politique monétaire**. La Réserve fédérale américaine (Fed) a un **double mandat** : stabilité des prix (une inflation d'environ 2 % mesurée par l'indice PCE) et **plein emploi**. La Banque centrale européenne (BCE) a pour objectif principal la **stabilité des prix** (cible de 2 %). D'autres (Banque d'Angleterre, Banque du Japon, Banque nationale suisse) ont leurs propres cadres.",
          "L'**indépendance** vis-à-vis du pouvoir politique est essentielle : un gouvernement est tenté de financer ses dépenses par la création monétaire et de relancer l'économie avant les élections, au prix de l'inflation. Les pays où les banques centrales ont perdu cette indépendance ont connu des inflations élevées (Argentine, Turquie, Zimbabwe…). La **crédibilité** de la banque centrale est un actif : si le public croit qu'elle atteindra son objectif, les anticipations d'inflation restent calmes.",
          "L'outil principal est le **taux directeur** : le taux auquel les banques se refinancent auprès de la banque centrale ou se prêtent entre elles (fed funds aux États-Unis, taux de dépôt à la BCE). Il influence tous les taux de l'économie : prêts immobiliers, crédits aux entreprises, rendement des obligations courtes. D'autres outils : les **réserves obligatoires**, les **opérations de refinancement** et les **opérations d'open market** (achats et ventes de titres).",
          "Les banques centrales utilisent aussi la **communication** : la **forward guidance** (indiquer la trajectoire probable des taux) agit sur les taux longs sans rien faire. Aux États-Unis, le comité (FOMC) se réunit environ huit fois par an ; les marchés surveillent le communiqué, la conférence de presse du président, les procès-verbaux et les projections des membres (le « dot plot »). Un mot changé dans un communiqué peut faire bouger les marchés.",
        ],
        key: ['Fed : double mandat ; BCE : stabilité des prix', 'Indépendance et crédibilité', 'Taux directeur + communication (forward guidance)'],
      },
      {
        id: 'bc-transmission',
        title: 'Comment un changement de taux se transmet',
        body: [
          "Quand la banque centrale **relève** ses taux, les canaux de transmission sont multiples. Le **canal du crédit** : emprunter coûte plus cher, ménages et entreprises empruntent et investissent moins. Le **canal des actifs** : les obligations existantes baissent, les actions sont actualisées à un taux plus élevé, l'immobilier ralentit ; la richesse des ménages diminue. Le **canal du change** : une hausse des taux attire les capitaux et renforce la monnaie, ce qui pèse sur les exportations et réduit l'inflation importée. Le **canal des anticipations** : le seul fait de l'annoncer modifie les comportements.",
          "Ces effets sont **différés** : on estime souvent qu'il faut 12 à 18 mois pour que l'effet d'un changement de taux se manifeste pleinement sur l'économie. Milton Friedman parlait de « délais longs et variables ». Cela explique le risque de **sur-réaction** : si la banque centrale continue de monter en attendant d'en voir l'effet, elle peut aller trop loin et provoquer une récession (« atterrissage brutal »). L'objectif souhaité est l'**atterrissage en douceur** : inflation ramenée à la cible sans récession, ce qui est rare.",
          "Les marchés **anticipent** : ils n'attendent pas la décision, ils la prévoient. Les taux à terme et les produits dérivés permettent de lire les probabilités de hausse ou de baisse. Une décision **conforme** aux attentes a peu d'effet ; c'est l'écart, la surprise, qui bouge les prix. Un autre classique : « acheter la rumeur, vendre l'info », quand une baisse de taux annoncée est déjà dans les cours.",
          "Pour t'entraîner, observe dans Meridian le comportement de TLT (obligations longues), QQQ (technologie, sensible aux taux), SPY et UUP (dollar) lors des réunions de la Fed et des publications d'inflation. Tu verras que les grands mouvements viennent presque toujours d'un **changement d'attente** sur la trajectoire des taux.",
        ],
        key: ['Canaux : crédit, actifs, change, anticipations', 'Délais longs et variables : risque de sur-réaction', 'Le marché réagit à la surprise, pas à la décision'],
      },
      {
        id: 'bc-taylor',
        title: 'La règle de Taylor : un repère de lecture',
        body: [
          "Comment savoir si une banque centrale est « trop souple » ou « trop sévère » ? En 1993, l'économiste **John Taylor** propose une règle simple qui décrit assez bien la politique de la Fed : taux directeur = taux réel neutre + inflation + 0,5 × (inflation − cible) + 0,5 × écart de production. En clair : on monte les taux quand l'inflation dépasse la cible **ou** quand l'économie surchauffe (production au-dessus du potentiel), on les baisse dans le cas inverse.",
          "Le **taux neutre** (r*) est le taux qui ne stimule ni ne freine l'économie. Il n'est pas observable : il s'estime par des modèles, et il est très débattu (il semblait proche de 0-1 % dans les années 2010, peut-être plus haut depuis). C'est la principale fragilité de la règle. L'**écart de production** (output gap) est lui aussi une estimation, révisée régulièrement.",
          "Utilisation pratique : calculer la règle avec l'inflation et l'écart de production du moment, et la comparer au taux réel. En 2021, la règle suggérait un taux nettement supérieur à celui de la Fed (proche de 0), ce qui a nourri l'argument que la banque centrale était « en retard » face à l'inflation. Le simulateur te permet de refaire cet exercice avec tes propres hypothèses.",
          "La règle de Taylor n'est ni une loi ni une prévision : les banques centrales **jugent** davantage de variables (emploi, anticipations d'inflation, stabilité financière, conditions de crédit) et réagissent aux chocs. Mais elle fournit un **ordre de grandeur** utile : si le taux de la banque centrale s'écarte beaucoup de la règle, il faut comprendre pourquoi.",
        ],
        tool: 'taylor',
        key: ['Taylor : réagit à l’inflation et à l’écart de production', 'Le taux neutre r* n’est pas observable', 'Un repère, pas une loi'],
      },
      {
        id: 'bc-qe',
        title: 'QE, QT et politiques non conventionnelles',
        body: [
          "Quand le taux directeur atteint **zéro** (la « borne inférieure »), la banque centrale ne peut plus baisser les taux facilement. Elle recourt alors à des politiques **non conventionnelles**. Le **QE** (quantitative easing, assouplissement quantitatif) : elle achète des obligations (d'État, parfois d'entreprises ou hypothécaires) en créant de la monnaie de banque centrale. Cela fait baisser les taux longs, soutient le crédit et pousse les investisseurs vers des actifs plus risqués.",
          "Le bilan de la Fed est passé de moins de 1 000 milliards de dollars avant 2008 à plus de 4 000 milliards en 2014, puis à environ 9 000 milliards en 2022 après les achats massifs pendant la pandémie. Le **QT** (quantitative tightening) fait l'inverse : la banque centrale laisse arriver à échéance ses titres sans les remplacer (ou les vend), ce qui retire de la liquidité. Les effets du QT sur les marchés sont plus difficiles à mesurer que ceux du QE.",
          "D'autres outils : les **taux négatifs** (BCE, Banque du Japon, Banque nationale suisse, Suède dans les années 2010), le **contrôle de la courbe des taux** (la Banque du Japon a fixé un plafond sur le rendement à 10 ans entre 2016 et 2024), les **prêts à long terme aux banques**. Chacun a ses effets secondaires : marges bancaires comprimées, distorsion des prix des actifs, dépendance des marchés à la liquidité de la banque centrale.",
          "Les critiques du QE : il favorise la hausse des actifs financiers et donc les détenteurs de patrimoine ; il pourrait entretenir des bulles ; il rend plus difficile la sortie (la « crainte de la sortie », comme lors du « taper tantrum » de 2013 quand la simple évocation d'un ralentissement des achats a fait monter les taux). Ses défenseurs estiment qu'il a **évité une dépression** en 2009 et en 2020. Le débat reste ouvert.",
        ],
        key: ['QE : achats d’obligations par création monétaire', 'QT : retrait de liquidité', 'Taper tantrum 2013 : la sortie est délicate'],
      },
      {
        id: 'bc-histoire',
        title: 'Cas : Volcker (1979-1982) et le retour de l’inflation (2022)',
        body: [
          "À la fin des années 1970, l'inflation américaine dépasse 13 % (chocs pétroliers, politique monétaire laxiste). En 1979, **Paul Volcker** devient président de la Fed et décide de la casser : le taux directeur est porté jusqu'à environ **20 %** en 1981. Le coût est brutal : deux récessions rapprochées, un chômage proche de 11 % fin 1982, des faillites d'entreprises et d'agriculteurs. Mais l'inflation retombe à 3-4 % en 1983, et la crédibilité de la Fed est restaurée pour une génération.",
          "La leçon : combattre une inflation installée coûte cher, et plus on tarde, plus c'est coûteux. Volcker a accepté l'impopularité pour rétablir la crédibilité. Cela explique en partie la réaction de la Fed en 2022 : après avoir qualifié l'inflation de « transitoire » en 2021, elle relève ses taux de près de 0 % à plus de 4 % en un an, l'un des cycles de resserrement les plus rapides depuis les années 1980, par peur de répéter l'erreur des années 1970.",
          "Les marchés en 2022 : obligations en forte baisse (voir le module sur les obligations), actions de croissance durement touchées, dollar très fort, rupture de plusieurs « bulles » (crypto-actifs, valeurs technologiques non rentables). En 2023, des faillites de banques régionales américaines (Silicon Valley Bank, mars 2023) ont rappelé que des hausses de taux rapides révèlent les fragilités du système : SVB détenait beaucoup d'obligations dont la valeur avait chuté.",
          "Ce que cela t'apprend : (1) les banques centrales peuvent et doivent parfois **provoquer** un ralentissement ; (2) leur crédibilité est le véritable actif ; (3) les hausses de taux **brisent** quelque chose, souvent là où personne ne regarde (bilan de banques, immobilier commercial, entreprises très endettées). Quand les taux montent vite, cherche **où se cachent les fragilités**.",
        ],
        study: {
          title: '2022 : le choc de taux sur la technologie, les obligations et le dollar (base 100)',
          from: '2021-12-31',
          to: '2022-12-31',
          series: [
            { label: 'QQQ (technologie)', color: '#8b7cf6', symbol: 'QQQ' },
            { label: 'TLT (obligations longues)', color: '#5aa9ff', symbol: 'TLT' },
            { label: 'UUP (dollar)', color: '#1fbf8f', symbol: 'UUP' },
          ],
          read: [
            "Le dollar monte pendant que les actifs de croissance et les obligations longues baissent : c'est la signature d'un resserrement monétaire rapide.",
            "Remarque que QQQ et TLT chutent ensemble : la hausse des taux touche les deux (actualisation des flux lointains).",
            "Compare les dates des gros mouvements avec les réunions de la Fed et les publications d'inflation.",
          ],
        },
        key: ['Volcker : taux à 20 %, crédibilité retrouvée', '2022 : resserrement le plus rapide depuis les années 1980', 'Les hausses de taux révèlent les fragilités (SVB, 2023)'],
      },
    ],
    quiz: [
      { q: 'Quel est le principal outil de la politique monétaire conventionnelle ?', options: ['Le taux directeur', 'Les impôts', 'Les dépenses publiques', 'Les droits de douane'], answer: 0, why: 'Le taux directeur influence tous les taux de l’économie.' },
      { q: 'Pourquoi l’indépendance des banques centrales est-elle importante ?', options: ['Pour éviter le financement monétaire des dépenses politiques et l’inflation', 'Pour fixer les prix des produits', 'Pour réduire les impôts', 'Elle n’est pas importante'], answer: 0, why: 'Sans indépendance, la tentation de créer de la monnaie pour relancer l’économie nourrit l’inflation.' },
      { q: 'Selon la règle de Taylor, quand l’inflation dépasse la cible, la banque centrale doit…', options: ['Baisser ses taux', 'Relever ses taux', 'Ne rien faire', 'Acheter des actions'], answer: 1, why: 'La règle augmente le taux quand l’inflation dépasse la cible ou que l’économie surchauffe.' },
      { q: 'Le QE consiste à…', options: ['Vendre des obligations pour retirer de la monnaie', 'Acheter des obligations en créant de la monnaie de banque centrale', 'Relever les réserves obligatoires', 'Fixer le cours des actions'], answer: 1, why: 'Il fait baisser les taux longs quand le taux directeur ne peut plus baisser.' },
      { q: 'Pourquoi les marchés réagissent-ils plus à la surprise qu’à la décision ?', options: ['Ils anticipent déjà la décision attendue', 'Ils ne suivent pas les banques centrales', 'Les décisions sont secrètes', 'C’est une règle légale'], answer: 0, why: 'Les prix intègrent les probabilités : seul l’écart avec les attentes crée un mouvement.' },
      { q: 'Quel enseignement retire-t-on de l’épisode Volcker ?', options: ['Combattre l’inflation installée est coûteux mais restaure la crédibilité', 'L’inflation disparaît toute seule', 'Les taux élevés n’ont pas d’effet', 'Il faut supprimer la banque centrale'], answer: 0, why: 'Le coût fut une récession sévère, le bénéfice une inflation maîtrisée pendant des décennies.' },
    ],
  },

  /* ============================ INDICATEURS ET CYCLE ============================ */
  {
    part: 'Macro et géopolitique',
    id: 'indicateurs-cycle',
    title: 'Indicateurs économiques et cycle',
    level: 'Intermédiaire',
    minutes: 45,
    intro: "Chaque semaine, des chiffres font bouger les marchés. Tu apprends ce qu'ils mesurent, lesquels comptent vraiment et comment les marchés les lisent, avec le calendrier économique de Meridian comme terrain d'entraînement.",
    lessons: [
      {
        id: 'in-croissance',
        title: 'Croissance, emploi, consommation',
        body: [
          "Le **PIB** (produit intérieur brut) mesure la valeur de tout ce qui est produit dans un pays. On regarde sa **croissance** d'un trimestre à l'autre (souvent annualisée aux États-Unis) et d'une année à l'autre. Il est publié avec retard et révisé, donc moins utile pour le trading que pour l'analyse de fond. Les marchés se concentrent sur des indicateurs plus **fréquents et plus précoces**.",
          "Le **marché du travail** : le rapport mensuel sur l'emploi américain (le **NFP**, nonfarm payrolls, publié le premier vendredi du mois) donne le nombre d'emplois créés, le taux de chômage et la croissance des salaires. C'est l'un des chiffres les plus suivis car il informe sur la santé de l'économie et sur la politique de la Fed. Un emploi très fort peut être « mauvaise nouvelle pour les marchés » s'il laisse penser que la Fed devra relever ses taux. Les **inscriptions hebdomadaires au chômage** sont un indicateur précoce.",
          "La **consommation** (environ 70 % du PIB américain) : les ventes au détail, la confiance des consommateurs (Michigan, Conference Board), le revenu disponible. Un consommateur qui ralentit annonce souvent un ralentissement général. Les **enquêtes auprès des directeurs d'achats** (PMI, ISM) : un indice supérieur à 50 indique une expansion de l'activité, inférieur à 50 une contraction. Ils sont publiés tôt (dès le début du mois) et sont suivis par les marchés.",
          "L'**immobilier** (mises en chantier, permis de construire, ventes de logements) est très sensible aux taux et précède souvent les retournements. La **production industrielle**, les **commandes de biens durables** reflètent l'investissement. Aucun indicateur ne suffit : on cherche une **convergence** de signaux, et on se méfie d'un chiffre isolé.",
        ],
        key: ['PIB : en retard ; NFP, PMI, chômage hebdo : plus précoces', 'PMI > 50 : expansion', 'Une bonne nouvelle économique peut être mauvaise pour les marchés'],
      },
      {
        id: 'in-inflation',
        title: 'Mesurer l’inflation',
        body: [
          "L'**IPC** (indice des prix à la consommation, CPI en anglais) mesure l'évolution du prix d'un panier de biens et services représentatif des dépenses des ménages. On distingue l'inflation **totale** et l'inflation **sous-jacente** (core), qui exclut l'énergie et l'alimentation, très volatiles, pour mieux voir la tendance. La Fed cible l'indice **PCE** (dépenses de consommation), proche mais pondéré différemment.",
          "On regarde aussi les **prix à la production** (PPI), les **salaires** (une spirale prix-salaires nourrit l'inflation), les **anticipations d'inflation** (enquêtes, mais aussi le marché : l'écart entre le rendement d'une obligation classique et d'une obligation indexée, appelé « point mort d'inflation »). Si les anticipations se « désancrent », l'inflation s'installe, et la banque centrale doit réagir plus fort.",
          "Causes d'inflation : l'inflation **par la demande** (trop de demande pour une offre limitée, relance budgétaire et monétaire), l'inflation **par les coûts** (chocs d'offre : pétrole 1973 et 1979, ruptures d'approvisionnement 2021, énergie 2022), et l'inflation **par les anticipations** (si tout le monde s'attend à des prix en hausse, il demande des salaires plus élevés). L'inflation de 2021-2022 combinait les trois.",
          "La **courbe de Phillips** décrit un arbitrage entre chômage et inflation : un chômage bas pousse les salaires et les prix. Les années 1970 ont montré une **stagflation** (inflation élevée avec croissance faible et chômage élevé), que cette courbe ne prévoyait pas. Pour les marchés, la stagflation est le pire scénario : les banques centrales ne peuvent ni relancer (inflation) ni freiner trop (récession). Les actions et les obligations souffrent ensemble.",
        ],
        key: ['IPC total vs sous-jacent ; la Fed suit le PCE', 'Désancrage des anticipations = danger', 'Stagflation : pire scénario pour actions et obligations'],
      },
      {
        id: 'in-recession',
        title: 'Cycle, récession et indicateurs avancés',
        body: [
          "On dit souvent qu'une **récession** est deux trimestres consécutifs de baisse du PIB. C'est une règle pratique, pas une définition officielle. Aux États-Unis, c'est le **NBER** (un comité d'économistes) qui date les récessions, de façon rétrospective, en regardant une « baisse significative de l'activité économique, étendue à l'ensemble de l'économie et durant plus de quelques mois » : emploi, production, revenus, ventes. La récession de 2020 n'a duré que deux mois (février-avril) : la plus courte de l'histoire.",
          "Les **indicateurs avancés** : la **courbe des taux** (une inversion a précédé la plupart des récessions américaines), les **permis de construire**, les **commandes de biens durables**, les **inscriptions au chômage**, les **spreads de crédit** qui s'élargissent, les **indices de confiance**, la **règle de Sahm** (un déclenchement signalé quand la moyenne sur trois mois du taux de chômage dépasse de 0,5 point son plus bas des 12 mois précédents). Aucun n'est infaillible : on les combine.",
          "Les marchés **devancent** l'économie : les actions chutent généralement **avant** la récession et touchent un creux **avant** la reprise, souvent quand les nouvelles économiques sont encore mauvaises. C'est pourquoi « attendre que l'économie aille mieux pour acheter » fait souvent acheter trop tard. À l'inverse, un marché qui monte peut précéder une récession qui ne vient pas : le « soft landing » de 2023-2024.",
          "Le cycle de **rotation sectorielle** (voir le module de macroéconomie) suit ces phases : sortie de récession (finance, consommation discrétionnaire, petites capitalisations), expansion (technologie, industrie), fin de cycle (énergie, matériaux), récession (défensifs). Ce schéma est utile, pas mécanique : chaque cycle a ses spécificités, et la dernière décennie a été dominée par la technologie quel que soit le cycle.",
        ],
        key: ['Récession : datée a posteriori par le NBER', 'Indicateurs avancés : courbe des taux, chômage, crédit, confiance', 'Les marchés devancent l’économie'],
      },
      {
        id: 'in-reaction',
        title: 'Comment les marchés réagissent aux chiffres',
        body: [
          "Le **calendrier économique** liste les publications à venir avec le chiffre **attendu** (consensus), le chiffre **précédent** et, une fois publié, le chiffre **réel**. L'onglet calendrier de Meridian en donne un aperçu. L'effet sur les prix vient de la **surprise** : réel − attendu. Un chiffre d'emploi de +250 000 est « bon » ou « mauvais » selon que le consensus était de 150 000 ou de 300 000.",
          "Le **régime du marché** compte : en période d'inflation élevée, un chiffre d'emploi fort fait **baisser** les actions et les obligations (car il pousse la Fed à relever les taux) ; en période de peur de récession, un chiffre d'emploi faible est **mauvais** pour les actions (la croissance inquiète) et peut être bon pour les obligations. La **même nouvelle** a des effets opposés selon ce que le marché craint le plus. Savoir identifier ce qui préoccupe le marché est une compétence clé.",
          "Au moment de la publication, les mouvements peuvent être violents et erratiques : spreads élargis, **volatilité** élevée, exécution de mauvaise qualité. Les ordres au marché y sont risqués. De nombreux investisseurs évitent de prendre des positions juste avant les chiffres majeurs ; d'autres les utilisent sur des horizons plus longs en ignorant le bruit de la première minute.",
          "Exercice : choisis une publication passée (IPC, emploi, réunion de la Fed) et regarde dans Meridian la réaction du jour sur SPY, TLT, UUP et GLD. Pose-toi ces questions : le chiffre était-il au-dessus ou au-dessous du consensus ? Quelle était la peur dominante du marché ce jour-là ? La réaction s'est-elle maintenue le lendemain ? Tu construis ainsi un sens du **régime** de marché.",
        ],
        key: ['Surprise = réel − consensus', 'Même chiffre, réaction opposée selon le régime', 'Éviter les ordres au marché lors des publications'],
      },
    ],
    quiz: [
      { q: 'Que signifie un PMI manufacturier de 47 ?', options: ['Expansion de l’activité', 'Contraction de l’activité', 'Inflation de 47 %', 'Chômage élevé'], answer: 1, why: 'Au-dessus de 50 : expansion ; en dessous : contraction.' },
      { q: 'Qui date officiellement les récessions américaines ?', options: ['La Fed', 'Le NBER', 'Le Trésor', 'Le FMI'], answer: 1, why: 'Le NBER, de façon rétrospective, selon plusieurs indicateurs.' },
      { q: 'L’inflation sous-jacente exclut…', options: ['Les loyers', 'L’énergie et l’alimentation', 'Les salaires', 'Les services'], answer: 1, why: 'Ces deux postes sont volatils : l’indicateur sous-jacent fait mieux ressortir la tendance.' },
      { q: 'La stagflation est…', options: ['Forte croissance et inflation faible', 'Inflation élevée avec croissance faible et chômage élevé', 'Déflation et chômage bas', 'Un type d’obligation'], answer: 1, why: 'Situation des années 1970, très difficile pour les banques centrales et pour les marchés.' },
      { q: 'En période d’inflation élevée, un chiffre d’emploi très supérieur aux attentes fait souvent…', options: ['Monter les obligations', 'Baisser les actions et les obligations (anticipation de hausse de taux)', 'Baisser le dollar', 'Aucun effet'], answer: 1, why: 'Le marché craint que la banque centrale relève encore ses taux.' },
    ],
  },

  /* ============================ DEVISES ============================ */
  {
    part: 'Macro et géopolitique',
    id: 'devises',
    title: 'Devises et flux internationaux',
    level: 'Avancé',
    minutes: 50,
    intro: "Le marché des changes est le plus grand du monde. Tu comprends ce qui fait bouger une monnaie, le rôle du dollar, le carry trade et pourquoi des régimes de change fixes explosent parfois.",
    lessons: [
      {
        id: 'fx-base',
        title: 'Le marché des changes',
        body: [
          "Une **paire de devises** s'exprime ainsi : EUR/USD = 1,10 signifie qu'un **euro** vaut 1,10 **dollar**. La première devise est la « base », la seconde la « cotée ». Quand EUR/USD monte, l'euro se renforce face au dollar. Le marché des changes est **décentralisé**, ouvert 24 heures sur 24 du lundi au vendredi, avec des volumes quotidiens de l'ordre de plusieurs milliers de milliards de dollars, loin devant les actions.",
          "Les acteurs : les **banques** (teneurs de marché), les **entreprises** (qui couvrent leur risque de change), les **gestionnaires d'actifs** (qui investissent à l'étranger), les **banques centrales**, les **spéculateurs**. Le **dollar américain** est impliqué dans environ 90 % des transactions et représente la majeure partie des réserves de change mondiales : c'est la **monnaie de réserve**. Les matières premières sont cotées en dollars, ce qui lui donne un rôle central.",
          "Un **taux de change** dépend de nombreux facteurs : les **différentiels de taux d'intérêt** (une monnaie aux rendements plus élevés attire les capitaux), l'**inflation** relative (la monnaie d'un pays à forte inflation tend à se déprécier), la **balance des paiements**, la croissance relative, la **stabilité politique**, et les **flux de refuge** en cas de crise. À court terme, les flux et les anticipations dominent ; à long terme, des facteurs fondamentaux comme la parité de pouvoir d'achat.",
          "La **parité de pouvoir d'achat** (PPA) affirme qu'à long terme, un même panier de biens doit coûter le même prix partout, une fois converti. Le **Big Mac index** de The Economist en est une illustration amusante. En pratique, les monnaies s'écartent de la PPA pendant des années, mais on observe un retour partiel sur le très long terme. Une monnaie très éloignée de la PPA est dite « surévaluée » ou « sous-évaluée ».",
        ],
        key: ['EUR/USD = prix d’un euro en dollars', 'Dollar : monnaie de réserve, ~90 % des transactions', 'Différentiels de taux, inflation, refuge, PPA'],
      },
      {
        id: 'fx-carry',
        title: 'Parité des taux et carry trade',
        body: [
          "La **parité des taux d'intérêt couverte** est une relation d'arbitrage : le cours à terme d'une devise reflète l'écart de taux entre les deux pays. La devise dont le taux est **plus élevé** cote **à terme moins cher** que le comptant. Si ce n'était pas le cas, on pourrait emprunter dans une devise, placer dans l'autre, se couvrir et gagner sans risque. Aucun repas gratuit si l'on se couvre.",
          "Le **carry trade** consiste à **ne pas se couvrir** : on emprunte dans une devise à taux bas (longtemps le yen, le franc suisse) pour placer dans une devise à taux élevé. On gagne le différentiel de taux tant que le change ne bouge pas. C'est une stratégie très répandue et rentable la plupart du temps, mais dont le risque est celui d'un **retournement brutal** : quand la peur monte, tout le monde débouclé en même temps, la devise de financement s'envole, la devise de placement chute, et les pertes se cumulent. On dit que le carry « monte par l'escalier et descend par l'ascenseur ».",
          "L'exemple récent : en août 2024, la Banque du Japon relève ses taux alors que la Fed laisse entrevoir des baisses ; le yen se renforce brutalement, de nombreux carry trades sont débouclés, et l'indice Nikkei perd environ 12 % en une seule séance (5 août 2024), l'une de ses pires journées depuis 1987, avant de se reprendre en partie. Un mouvement de devise peut provoquer un krach d'actions par effet de levier.",
          "Le simulateur illustre la mécanique : le différentiel de taux rapporte quelques pourcents par an, mais une dépréciation de 5 à 10 % de la devise de placement l'efface entièrement. C'est la raison pour laquelle les professionnels du carry gèrent le risque avec des stops, des options et une surveillance de la volatilité (le VIX des changes).",
        ],
        tool: 'fx',
        key: ['Parité couverte : le terme annule l’écart de taux', 'Carry trade : gains réguliers, pertes brutales', 'Août 2024 : le yen déclenche un krach d’actions'],
      },
      {
        id: 'fx-regimes',
        title: 'Régimes de change, interventions et crises',
        body: [
          "Un pays peut laisser sa monnaie **flotter** librement (dollar, euro, yen), la **fixer** à une autre devise (Hong Kong au dollar, avec une bande de fluctuation), la rattacher à un **panier**, ou adopter la monnaie d'un autre pays (dollarisation). Le **triangle d'incompatibilité** (ou trilemme de Mundell) : un pays ne peut pas avoir à la fois un **taux de change fixe**, la **libre circulation des capitaux** et une **politique monétaire indépendante**. Il doit renoncer à l'un des trois.",
          "Un taux de change fixe est défendu par la banque centrale avec ses **réserves de change** et ses taux d'intérêt. Si les marchés estiment que la défense est intenable, une **attaque spéculative** peut forcer l'abandon du régime. Le **16 septembre 1992** (« mercredi noir »), le Royaume-Uni, qui s'efforçait de maintenir la livre dans le mécanisme de change européen, doit renoncer malgré une hausse spectaculaire des taux ; le fonds de George Soros a réalisé environ un milliard de dollars de gain en pariant sur la baisse de la livre.",
          "**Crise asiatique de 1997** : la Thaïlande abandonne le rattachement de son baht au dollar le 2 juillet 1997, entraînant la chute des monnaies de l'Indonésie, de la Corée du Sud, de la Malaisie. Les entreprises endettées en dollars voient leur dette exploser en monnaie locale. **Suisse, 15 janvier 2015** : la Banque nationale suisse abandonne sans prévenir son plancher de 1,20 franc pour un euro, le franc s'envole de plus de 20 % en quelques minutes, plusieurs courtiers font faillite à cause de clients à fort levier.",
          "Leçons : (1) les régimes fixes peuvent **tenir longtemps** puis **casser d'un coup** ; (2) l'**endettement en devise étrangère** est une vulnérabilité majeure ; (3) le levier sur les changes est dangereux (des mouvements de 20 % en minutes sont rares mais possibles) ; (4) les banques centrales peuvent **changer de règle** sans préavis. Pour un investisseur, une position de change non couverte ajoute un risque supplémentaire à un placement étranger.",
        ],
        key: ['Trilemme : change fixe, capitaux libres, politique indépendante', '1992 (livre), 1997 (baht), 2015 (franc suisse)', 'Dette en devise étrangère = vulnérabilité'],
      },
      {
        id: 'fx-dollar',
        title: 'Le dollar, refuge et moteur',
        body: [
          "Le **dollar** se comporte souvent comme un **refuge** : en période de stress mondial, il monte, car les investisseurs rapatrient leurs capitaux vers des actifs américains liquides et sûrs (les Treasuries) et parce que beaucoup de dettes mondiales sont libellées en dollars (il faut s'en procurer pour rembourser). On parle du « **sourire du dollar** » : il tend à monter quand l'économie américaine surperforme **et** quand le monde va mal, et à baisser dans les périodes de croissance mondiale équilibrée.",
          "Un dollar fort a des conséquences en chaîne : il **pèse** sur les bénéfices des multinationales américaines (ventes à l'étranger converties en moins de dollars), sur les **matières premières** (cotées en dollars, plus chères pour les autres pays), sur les **pays émergents endettés en dollars**, et il **réduit l'inflation** américaine (importations moins chères). Un dollar faible fait l'inverse. Dans Meridian, l'ETF UUP permet de suivre l'indice du dollar.",
          "Les **balances des paiements** : un pays qui importe plus qu'il n'exporte a un déficit de la **balance courante**, financé par des entrées de capitaux. Les États-Unis ont un déficit courant structurel, financé par l'appétit mondial pour les actifs américains. Cet équilibre repose sur la **confiance** : certains observateurs s'interrogent sur la durabilité de la domination du dollar (diversification des réserves vers l'or, l'euro, le yuan), d'autres soulignent l'absence d'alternative aussi liquide et profonde.",
          "Pour t'exercer : regarde la corrélation entre le dollar (UUP), l'or (GLD) et les actions émergentes lors des phases de stress. Tu constateras que le dollar est un **thermomètre** de la liquidité mondiale. Pour un investisseur européen, rappelle-toi : un placement en actions américaines est aussi un pari sur le dollar, sauf si l'on se couvre.",
        ],
        key: ['Dollar refuge : monte en cas de stress mondial', 'Dollar fort : pèse sur matières premières, émergents, multinationales US', 'Un placement étranger = aussi un pari sur la devise'],
      },
    ],
    quiz: [
      { q: 'EUR/USD passe de 1,05 à 1,10. Cela signifie que…', options: ['L’euro se renforce face au dollar', 'L’euro s’affaiblit', 'Le dollar se renforce', 'Rien ne change'], answer: 0, why: 'Il faut plus de dollars pour acheter un euro : l’euro a monté.' },
      { q: 'Selon la parité des taux couverte, la devise à taux d’intérêt plus élevé cote à terme…', options: ['Plus cher que le comptant', 'Moins cher que le comptant', 'Au même prix', 'Sans rapport avec les taux'], answer: 1, why: 'Le cours à terme compense le différentiel de rendement, sinon il y aurait un arbitrage sans risque.' },
      { q: 'Le principal risque du carry trade est…', options: ['Un taux d’intérêt trop bas', 'Un retournement brutal de la devise de placement', 'Les impôts', 'Un spread trop faible'], answer: 1, why: 'Une dépréciation rapide efface des mois de gains de portage.' },
      { q: 'Le trilemme de Mundell dit qu’un pays ne peut avoir simultanément…', options: ['Croissance, inflation et chômage bas', 'Change fixe, libre circulation des capitaux et politique monétaire indépendante', 'Dette, déficit et excédent', 'Exportations, importations et devise forte'], answer: 1, why: 'Il doit renoncer à l’un des trois.' },
      { q: 'Un dollar très fort tend à…', options: ['Faciliter la vie des pays endettés en dollars', 'Peser sur les matières premières et les pays émergents endettés en dollars', 'Augmenter les bénéfices des multinationales américaines', 'Faire monter l’inflation américaine'], answer: 1, why: 'Les matières premières coûtent plus cher aux autres pays et les dettes en dollars deviennent plus lourdes.' },
    ],
  },

  /* ============================ CRISES ET DETTES ============================ */
  {
    part: 'Macro et géopolitique',
    id: 'crises-dettes',
    title: 'Bulles, crises financières et dette',
    level: 'Avancé',
    minutes: 55,
    intro: "Les crises se ressemblent plus qu'on ne le croit. En connaître le scénario type aide à repérer l'euphorie, à comprendre la panique, et à juger si une dette publique est soutenable.",
    lessons: [
      {
        id: 'cr-bulles',
        title: 'Anatomie d’une bulle',
        body: [
          "Une **bulle** est une hausse des prix d'un actif très au-delà de sa valeur fondamentale, entretenue par l'espoir de le revendre plus cher. L'économiste **Charles Kindleberger** décrit un schéma en cinq phases : le **déplacement** (une innovation ou un choc qui ouvre une opportunité : internet, crédit bon marché), le **boom** (les prix montent, le crédit s'étend), l'**euphorie** (tout le monde veut en être, les critères de prudence sont oubliés), la **prise de profits** (les initiés vendent) et la **panique** (la baisse s'auto-alimente).",
          "**Hyman Minsky** apporte la dimension financière : la stabilité engendre l'instabilité. Dans les périodes calmes, les agents prennent plus de risques et s'endettent plus. Il distingue trois types de financement : **couvert** (les revenus paient intérêts et capital), **spéculatif** (les revenus paient les intérêts, mais le capital doit être refinancé) et **Ponzi** (il faut que l'actif monte pour rembourser). Quand la proportion de financement Ponzi augmente, le système devient fragile : un petit choc suffit à tout renverser, le « **moment Minsky** ».",
          "Exemples : la **tulipomanie** hollandaise (1637, souvent citée même si son ampleur est débattue), la **bulle des mers du Sud** (1720), le **krach de 1929** (le Dow Jones perd près de 90 % entre 1929 et 1932), la **bulle japonaise** (le Nikkei atteint environ 39 000 points fin 1989 et ne retrouve ce niveau qu'en 2024), la **bulle internet** (le Nasdaq perd environ 78 % entre mars 2000 et octobre 2002), la **bulle immobilière américaine** (2008).",
          "Signaux d'alerte fréquents : un **crédit** en forte expansion, des **valorisations** extrêmes par rapport à l'histoire, de **nouveaux investisseurs** qui arrivent en masse (conversations de fin de repas sur les actions, applications dans les classements des téléchargements), des justifications du type « cette fois, c'est différent » (le livre de Reinhart et Rogoff sur huit siècles de crises porte ce titre), des **introductions en bourse** de plus en plus spéculatives. Les repérer ne dit **pas quand** la bulle éclate : elle peut durer des années.",
        ],
        key: ['Kindleberger : déplacement, boom, euphorie, profits, panique', 'Minsky : la stabilité engendre l’instabilité', '« Cette fois, c’est différent » : alerte'],
      },
      {
        id: 'cr-krachs',
        title: 'Krachs : mécanismes de contagion',
        body: [
          "Un **krach** est une chute brutale. Les mécanismes qui l'amplifient : les **ventes forcées** (appels de marge, rachats de positions à découvert), l'**assurance de portefeuille** automatisée, les **fonds indiciels** et les ETF, les **stratégies de volatilité**, la **liquidité qui disparaît** (les teneurs de marché se retirent), le **levier** des investisseurs et des banques. Plus le levier est élevé, plus la spirale est rapide.",
          "Le **lundi 19 octobre 1987** : le Dow Jones perd environ 22,6 % en une seule séance, la pire de son histoire. Les causes débattues : valorisations élevées, hausse des taux, et surtout l'« assurance de portefeuille » (des programmes qui vendaient automatiquement des contrats à terme quand le marché baissait, ce qui amplifiait la baisse). La Fed de Greenspan injecte immédiatement de la liquidité : l'économie échappe à la récession.",
          "**2008** : la crise des « subprimes » : des prêts immobiliers risqués, titrisés puis vendus aux banques du monde entier. Quand l'immobilier baisse, les titres perdent leur valeur, les banques doutent les unes des autres, le crédit se fige. La faillite de Lehman Brothers (15 septembre 2008) provoque une panique mondiale. Réponse : sauvetages bancaires, baisse des taux à zéro, QE. **Mars 2020** : en quelques semaines, le S&P 500 perd environ 34 % puis rebondit avec l'intervention massive des banques centrales et des États : le krach le plus rapide de l'histoire, suivi du rebond le plus rapide.",
          "Ce qu'on retient : (1) **tout est corrélé** dans une crise de liquidité ; (2) les banques centrales sont devenues **prêteurs en dernier ressort** pour tout le système, ce qui réduit la durée des crises mais crée un **aléa moral** (les investisseurs comptent sur elles : le « put de la Fed ») ; (3) les crises révèlent les **leviers cachés** ; (4) un investisseur sans levier, sans besoin de vendre, qui garde du cash et de la patience, est celui qui traverse le mieux les krachs.",
        ],
        key: ['Spirale : levier, ventes forcées, liquidité qui disparaît', '19/10/1987 : Dow −22,6 % ; 2008 : Lehman ; 2020 : krach éclair', 'Aléa moral : le « put » des banques centrales'],
      },
      {
        id: 'cr-dette',
        title: 'La dette publique est-elle soutenable ?',
        body: [
          "La **dette publique** est le cumul des déficits passés. On la mesure en **pourcentage du PIB** (revenu de la nation), car une dette de 1 000 milliards n'a pas le même poids dans une économie de 1 000 ou de 10 000 milliards. Fin des années 2020, la dette dépasse 100 % du PIB aux États-Unis, en France, en Italie ; elle est supérieure à 250 % au Japon. Ces chiffres ne sont pas en eux-mêmes des signes de crise : tout dépend de **qui détient la dette**, dans quelle **monnaie**, et à quel **taux**.",
          "La dynamique : dette/PIB(t+1) = dette/PIB(t) × (1 + r)/(1 + g) − solde primaire, où r est le taux d'intérêt moyen, g la croissance nominale du PIB, et le solde primaire le solde budgétaire hors intérêts. Si **r > g**, la dette augmente par l'effet « boule de neige » même sans nouveau déficit primaire. Si **r < g**, elle diminue naturellement : c'est ce qui a facilité la décennie 2010 (taux très bas), et ce qui rend la hausse des taux de 2022 problématique pour les États très endettés.",
          "Les **risques** : une **crise de confiance** peut faire monter les taux, ce qui augmente la charge d'intérêts, ce qui aggrave la dette : une spirale. La **zone euro** en a fait l'expérience en 2010-2012 (Grèce, Irlande, Portugal, Espagne, Italie) : les États ne contrôlaient pas leur monnaie. Le **26 juillet 2012**, Mario Draghi, président de la BCE, déclare que la BCE fera « **whatever it takes** » pour préserver l'euro : les spreads se détendent presque immédiatement, sans que la BCE ait eu à acheter quoi que ce soit.",
          "Un État qui s'endette dans **sa propre monnaie** (États-Unis, Japon, Royaume-Uni) ne peut pas faire défaut involontairement au sens strict : il peut créer la monnaie. Mais cela risque de se payer en **inflation** ou en dépréciation de la monnaie. Un État endetté en **devise étrangère** ou dans une union monétaire est beaucoup plus vulnérable. Essaie le simulateur : tu verras comment un petit écart entre r et g, sur vingt ans, change tout.",
        ],
        tool: 'debt',
        key: ['r > g : effet boule de neige', 'Whatever it takes (Draghi, 26/07/2012)', 'Dette en monnaie propre vs devise étrangère'],
      },
      {
        id: 'cr-lecons',
        title: 'Ce que les crises apprennent à l’investisseur',
        body: [
          "**Le levier tue.** Presque toutes les grandes faillites impliquent un endettement excessif. Un investisseur qui n'est pas forcé de vendre peut survivre à presque tout ; celui qui est forcé de vendre au pire moment subit des pertes définitives. Règle simple : ne jamais emprunter pour investir plus que ce qu'on pourrait perdre sans devoir liquider.",
          "**La diversification compte, mais pas toujours.** En crise de liquidité, tout baisse sauf quelques refuges (Treasuries, dollar, or par moments). Mais la leçon de 2022 est que ce refuge peut aussi fléchir. Penser en **régimes** (croissance, inflation, récession, déflation) plutôt qu'en classes d'actifs aide à construire un portefeuille robuste.",
          "**Les rebonds sont rapides.** Les meilleurs jours de la bourse se produisent souvent à côté des pires. Manquer ces quelques jours réduit fortement le rendement long terme. Mars 2020 en est l'illustration : −34 % puis récupération complète en quelques mois. Vendre en panique **transforme une perte temporaire en perte définitive**.",
          "**L'humilité.** Personne n'a prévu l'heure exacte des crises. Les prévisions macroéconomiques sont mauvaises en général aux points de retournement. Le plus utile est d'avoir une **allocation** que l'on peut tenir psychologiquement, un **coussin de liquidité**, et un plan écrit pour les périodes difficiles. Rappelle-toi aussi de relire ton Journal de trading : tes propres réactions pendant une chute en disent plus que n'importe quel cours.",
        ],
        study: {
          title: 'Mars 2020 : le krach le plus rapide, puis le rebond (SPY et TLT, base 100)',
          from: '2020-01-02',
          to: '2020-12-31',
          series: [
            { label: 'SPY (actions US)', color: '#f5a524', symbol: 'SPY' },
            { label: 'TLT (obligations longues)', color: '#5aa9ff', symbol: 'TLT' },
          ],
          read: [
            "Repère la chute de SPY en février-mars, puis le rebond presque ininterrompu : la récupération est venue de l'intervention des banques centrales et des États.",
            "Même TLT a eu un moment de turbulence en mars : une crise de liquidité touche aussi les actifs refuges.",
            "À retenir : sortir en bas du creux aurait transformé une baisse temporaire en perte réelle.",
          ],
        },
        key: ['Le levier tue', 'Penser en régimes plutôt qu’en classes d’actifs', 'Vendre en panique rend la perte définitive'],
      },
    ],
    quiz: [
      { q: 'Selon Minsky, le financement « Ponzi » est celui où…', options: ['Les revenus paient intérêts et capital', 'Il faut que l’actif monte pour pouvoir rembourser', 'On n’emprunte pas', 'La dette est publique'], answer: 1, why: 'Ni le capital ni parfois les intérêts ne sont couverts par les revenus : tout dépend de la hausse de l’actif.' },
      { q: 'La séance du 19 octobre 1987 est célèbre car…', options: ['Le Dow Jones y a perdu environ 22 %', 'Lehman a fait faillite', 'Le pétrole était négatif', 'Les taux sont montés à 20 %'], answer: 0, why: 'Ce fut la plus forte baisse en une séance du Dow Jones.' },
      { q: 'Si le taux d’intérêt r dépasse la croissance g, la dette/PIB…', options: ['Baisse toute seule', 'Augmente par l’effet boule de neige, sauf excédent primaire suffisant', 'Reste stable', 'N’est pas affectée'], answer: 1, why: 'Le facteur (1 + r)/(1 + g) est supérieur à 1 : la dette croît plus vite que le PIB.' },
      { q: 'Que s’est-il passé après le « whatever it takes » de Draghi (2012) ?', options: ['Les spreads des pays périphériques se sont fortement détendus', 'L’euro a disparu', 'La BCE a fermé', 'Les taux ont explosé'], answer: 0, why: 'La seule promesse de soutien crédible a suffi à rassurer les marchés.' },
      { q: 'Quelle règle protège le plus des krachs ?', options: ['Utiliser le maximum de levier', 'Ne pas être contraint de vendre : pas de levier, du cash disponible', 'Acheter une seule action', 'Suivre les rumeurs'], answer: 1, why: 'Celui qui n’est pas forcé de vendre au pire moment évite de transformer une baisse temporaire en perte définitive.' },
    ],
  },

  /* ============================ GEOPOLITIQUE ============================ */
  {
    part: 'Macro et géopolitique',
    id: 'geopolitique',
    title: 'Géopolitique et marchés',
    level: 'Intermédiaire',
    minutes: 45,
    intro: "Guerres, sanctions, droits de douane, élections : comment les événements politiques passent-ils dans les prix ? Tu apprends à distinguer le bruit de ce qui change vraiment la donne, sans prétendre prédire les événements.",
    lessons: [
      {
        id: 'ge-canaux',
        title: 'Les canaux de transmission',
        body: [
          "Un événement géopolitique n'affecte les marchés que par des **canaux économiques** précis. (1) L'**énergie et les matières premières** : un conflit dans une zone productrice fait monter les prix. (2) Les **chaînes d'approvisionnement** : une rupture (détroit bloqué, usine fermée) crée des pénuries et de l'inflation. (3) Les **sanctions et le commerce** : droits de douane, embargos, restrictions d'exportations. (4) La **confiance** : incertitude, hausse de la volatilité, fuite vers les refuges. (5) Les **dépenses publiques** : défense, reconstruction.",
          "Une règle utile : l'effet dépend de **ce qui est réellement perturbé**. Un conflit loin des zones de production et sans effet sur les prix de l'énergie ni les chaînes d'approvisionnement a généralement un effet **court** sur les marchés d'actions. Les études sur de nombreux événements du XXe siècle (attaques, guerres, crises) montrent que les marchés baissent souvent à la nouvelle puis **récupèrent en quelques semaines ou mois**, sauf si l'événement provoque un choc économique durable.",
          "Les **refuges** habituels : le dollar, les Treasuries, l'or, le yen et le franc suisse (avec des exceptions), les valeurs défensives. Les **gagnants** de certains conflits : défense, énergie, cybersécurité ; les **perdants** : transport aérien, tourisme, industries consommatrices d'énergie. Mais ces réactions sont souvent **anticipées** très vite : acheter « après » la nouvelle rapporte rarement.",
          "Un piège : le **récit** domine, alors que les marchés sont sensibles aux **mesures** (prix du baril, indice de tension de la chaîne logistique, spreads de crédit, volatilité). Le suivi de quelques indicateurs concrets (pétrole, gaz, indice du dollar, VIX, or) vaut mieux que la lecture anxieuse des titres de presse. Meridian te donne ces repères en un coup d'œil dans le Briefing.",
        ],
        key: ['Cinq canaux : énergie, chaînes d’approvisionnement, sanctions, confiance, dépenses', 'Effet court sauf choc économique durable', 'Suivre des indicateurs concrets, pas le récit'],
      },
      {
        id: 'ge-energie',
        title: 'Cas : chocs pétroliers et 2022',
        body: [
          "**1973** : à la suite de la guerre du Kippour, les pays arabes de l'OPEP proclament un embargo contre les soutiens d'Israël. Le prix du pétrole **quadruple** en quelques mois. Le choc contribue à une inflation élevée, à une récession et à une bourse qui perd près de la moitié de sa valeur en 1973-1974. **1979** : la révolution iranienne provoque un second choc ; avec la hausse de l'inflation, Volcker relève les taux jusqu'à 20 %. Ces épisodes ont marqué des générations d'économistes : une **crise d'offre** est plus dangereuse que celle de demande, car on ne peut pas la combattre par des taux.",
          "**24 février 2022** : la Russie envahit l'Ukraine. Les États-Unis et l'Europe imposent des sanctions massives. La Russie est un grand exportateur de pétrole, de gaz, de blé, d'engrais et de métaux. Le Brent atteint environ 130-140 $ en mars ; le gaz naturel européen dépasse **300 € le mégawattheure** en août (contre une vingtaine d'euros avant la crise). L'inflation européenne dépasse 10 % à l'automne 2022. La BCE, qui avait des taux négatifs, doit les relever très rapidement.",
          "Réaction des marchés : les **actions** baissent mais sans effondrement spécifique (la baisse de 2022 s'explique surtout par les taux) ; les **matières premières** et l'énergie surperforment fortement ; l'**euro** chute temporairement sous la parité avec le dollar à l'été 2022 (premier passage sous 1 $ en vingt ans) ; les sociétés énergétiques voient leurs profits exploser. Ensuite, l'Europe diversifie ses sources de gaz (GNL, Norvège), et les prix retombent avec un hiver doux.",
          "Leçon : **ce qui compte est le choc d'offre et la substituabilité**. Quand le pays touché est un fournisseur essentiel, difficile à remplacer à court terme, le choc est fort ; quand des alternatives existent, il se résorbe. Observe le graphique ci-dessous pour voir le contraste entre l'énergie (XLE), les actions américaines et le dollar au cours de 2022.",
        ],
        study: {
          title: '2022 : énergie, actions américaines et dollar (base 100)',
          from: '2021-12-31',
          to: '2022-12-31',
          series: [
            { label: 'XLE (énergie)', color: '#fb923c', symbol: 'XLE' },
            { label: 'SPY (actions US)', color: '#f5a524', symbol: 'SPY' },
            { label: 'UUP (dollar)', color: '#1fbf8f', symbol: 'UUP' },
          ],
          read: [
            "L'énergie (XLE) fait le contraire du marché global : un exemple de rotation sectorielle liée à un choc d'offre.",
            "Le dollar est fort pendant la plus grande partie de l'année : refuge et écart de taux avec l'Europe et le Japon.",
            "Les baisses des actions ne s'expliquent pas par la guerre seule : la hausse des taux joue un rôle majeur.",
          ],
        },
        key: ['1973 et 1979 : chocs d’offre pétroliers', '2022 : énergie, blé, gaz, inflation européenne > 10 %', 'Ce qui compte : substituabilité'],
      },
      {
        id: 'ge-commerce',
        title: 'Droits de douane, technologie et chaînes d’approvisionnement',
        body: [
          "Un **droit de douane** est une taxe sur les importations. Il renchérit le produit importé, protège (en théorie) les producteurs locaux, et peut déclencher des **représailles**. Les économistes soulignent que, globalement, les droits de douane **réduisent** le commerce et la croissance et pèsent sur le consommateur, même si certains secteurs protégés en bénéficient. Pour les marchés, ils créent de l'**incertitude** et pèsent sur les marges des entreprises dont les chaînes d'approvisionnement traversent les frontières.",
          "Les tensions commerciales entre les États-Unis et la Chine à partir de 2018, puis les nouvelles annonces de droits de douane américains en 2025, ont provoqué de fortes secousses : baisse brutale des indices lors des annonces, puis rebond partiel quand des assouplissements ou des reports ont été annoncés. Observation générale : les marchés détestent l'**incertitude** plus que la mauvaise nouvelle connue, et les prix réagissent aux **changements de ton** autant qu'aux décisions.",
          "La **technologie** est devenue un enjeu stratégique. Les **semi-conducteurs** : une part majeure de la production avancée est concentrée à Taïwan (TSMC), ce qui rend l'économie mondiale dépendante d'une zone géopolitiquement sensible. Restrictions américaines sur les exportations de puces avancées vers la Chine, subventions à la production locale (CHIPS Act), rivalités sur l'intelligence artificielle. Les entreprises ajustent leurs chaînes (« relocalisation », « friend-shoring »), ce qui coûte cher et alimente l'inflation structurelle.",
          "Les **risques concentrés** : une dépendance à un seul pays, un seul fournisseur, un seul détroit (Ormuz pour le pétrole, Malacca pour le commerce asiatique, Suez, Panama). Pour juger une entreprise, demande-toi : où sont ses usines, ses fournisseurs, ses clients ? Que se passerait-il si une frontière se fermait ? Le **risque pays** est souvent sous-estimé dans les valorisations jusqu'à ce qu'il se réalise.",
        ],
        key: ['Droits de douane : incertitude et pression sur les marges', 'Semi-conducteurs : concentration à Taïwan', 'Chercher les dépendances d’une entreprise'],
      },
      {
        id: 'ge-methode',
        title: 'Une méthode pour réfléchir sans prédire',
        body: [
          "Personne ne prédit les événements géopolitiques de façon fiable, et personne ne prédit de façon fiable leur effet sur les prix. Une méthode plus modeste : (1) **identifier le canal** par lequel l'événement touchera l'économie (énergie, commerce, confiance) ; (2) **mesurer** l'exposition de ton portefeuille à ce canal (pays, secteur, devise, matières premières) ; (3) **vérifier les indicateurs** concrets plutôt que les titres de presse ; (4) **dimensionner** ses positions pour qu'un mauvais scénario soit supportable.",
          "Évite le **biais de narration** : après coup, tout événement semble avoir une cause évidente et un effet logique. En réalité, les mêmes événements produisent parfois des réactions opposées. Évite aussi le **biais d'actualité** : surpondérer le dernier événement parce qu'il est frais en mémoire. Et ne mélange pas tes **convictions politiques** avec tes décisions d'investissement : le marché ne récompense pas la morale, il récompense l'analyse des conséquences économiques.",
          "Le **temps** est un allié : sur de longues périodes, l'économie mondiale a absorbé guerres, pandémies, crises pétrolières, et les actions mondiales ont progressé. Mais ce n'est pas une garantie : certains marchés (Russie en 1917, Allemagne et Japon après 1945, Chine à certaines époques) ont ruiné leurs investisseurs. La **diversification géographique** est la réponse prudente : aucun pays n'est à l'abri d'un événement catastrophique.",
          "Pour finir ce cursus : la finance est un domaine où **comprendre les mécanismes** vaut mieux que prédire. Tu as maintenant les bases des marchés, des produits, de l'entreprise et de la macroéconomie. Rends-les utiles : tiens ton **Journal**, teste tes idées dans le **Laboratoire de stratégies**, suis le **Briefing** chaque jour, et reviens aux modules quand un événement te surprend. Aucun de ces contenus n'est un conseil d'investissement : c'est un outil pour **penser mieux**.",
        ],
        key: ['Canal, exposition, indicateurs, dimensionnement', 'Biais de narration et biais d’actualité', 'Diversification géographique'],
      },
    ],
    quiz: [
      { q: 'Quel type de choc est le plus difficile à combattre par la politique monétaire ?', options: ['Un choc de demande', 'Un choc d’offre (énergie, pénurie)', 'Une baisse des impôts', 'Une hausse des salaires'], answer: 1, why: 'Les taux n’ont pas d’effet sur l’offre de pétrole : relever les taux freine l’économie sans résoudre la pénurie.' },
      { q: 'En général, après un événement géopolitique sans choc économique durable, les marchés d’actions…', options: ['S’effondrent pour toujours', 'Baissent souvent puis récupèrent en semaines ou mois', 'Montent toujours', 'Ferment'], answer: 1, why: 'Les études montrent des reculs souvent temporaires, sauf si l’économie réelle est durablement touchée.' },
      { q: 'En 1973, le prix du pétrole a…', options: ['Été divisé par deux', 'Quadruplé environ après l’embargo de l’OPEP', 'Peu changé', 'Atteint zéro'], answer: 1, why: 'Ce premier choc pétrolier est une référence des chocs d’offre.' },
      { q: 'Pourquoi les semi-conducteurs sont-ils un enjeu géopolitique ?', options: ['Ils sont bon marché', 'Une part majeure de la production avancée est concentrée à Taïwan', 'Ils ne servent qu’aux jeux vidéo', 'Ils sont interdits'], answer: 1, why: 'La dépendance à une zone sensible crée un risque systémique pour l’économie mondiale.' },
      { q: 'Quel est le meilleur réflexe face à un événement géopolitique ?', options: ['Vendre tout immédiatement', 'Identifier le canal économique, mesurer son exposition, suivre des indicateurs concrets', 'Acheter sans analyser', 'Prédire le résultat'], answer: 1, why: 'On ne prédit pas l’événement, on évalue ce qu’il change pour ses positions.' },
    ],
  },
];