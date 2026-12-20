/* Cursus « Finance d'entreprise » de l'Académie Meridian.
   Contenu pédagogique original. Les exemples chiffrés sont illustratifs ; les repères historiques sont des ordres de grandeur.
   Rien ici n'est un conseil d'investissement. */
import type { Module } from './academyData';

export const ENTREPRISE_MODULES: Module[] = [
  /* ============================ ETATS FINANCIERS ============================ */
  {
    part: 'Finance d’entreprise',
    id: 'etats-financiers',
    title: 'Lire les états financiers',
    level: 'Intermédiaire',
    minutes: 55,
    intro: "Le prix d'une action raconte une histoire ; les comptes de l'entreprise en donnent les preuves. Tu apprends à lire les trois états financiers, à les relier entre eux et à repérer ce qui ressemble à du maquillage.",
    lessons: [
      {
        id: 'ef-trois',
        title: 'Les trois états et comment ils se relient',
        body: [
          "Toute entreprise cotée publie trois documents. Le **compte de résultat** décrit la performance sur une période (un trimestre, une année) : chiffre d'affaires, charges, résultat. Le **bilan** est une photographie à une date : à gauche (actif) ce que l'entreprise possède (trésorerie, stocks, créances, usines, brevets), à droite (passif) comment c'est financé (dettes et **capitaux propres**). Le **tableau des flux de trésorerie** explique comment l'argent réel est entré et sorti.",
          "Ils sont liés. Le résultat net du compte de résultat augmente les capitaux propres au bilan (moins les dividendes versés). Les investissements du tableau de flux deviennent des immobilisations au bilan. La variation de trésorerie du tableau de flux est exactement la variation de la ligne « trésorerie » du bilan. L'égalité fondamentale : **Actif = Dettes + Capitaux propres**. Si elle ne tient pas, il y a une erreur (ou une fraude).",
          "Le compte de résultat suit une cascade : **Chiffre d'affaires** − coût des ventes = **marge brute** ; − frais de fonctionnement = **résultat d'exploitation** (EBIT) ; − intérêts − impôts = **résultat net**. L'**EBITDA** est l'EBIT avant dotations aux amortissements : un indicateur de performance opérationnelle, très utilisé pour les multiples, mais qui ignore le coût des investissements.",
          "Les normes comptables varient : **IFRS** en Europe, **US GAAP** aux États-Unis. Elles diffèrent sur certains points (traitement des frais de développement, des stocks). Un analyste lit toujours les **notes annexes**, où se cachent les informations importantes : engagements hors bilan, litiges, méthodes d'évaluation, concentration de clients.",
        ],
        key: ['Résultat = performance ; bilan = photographie ; flux = argent réel', 'Actif = Dettes + Capitaux propres', 'Toujours lire les notes annexes'],
      },
      {
        id: 'ef-cash',
        title: 'Bénéfice contre trésorerie',
        body: [
          "Le résultat net est un chiffre **comptable** : il enregistre les ventes quand elles sont faites, pas quand elles sont payées, et étale les investissements via des amortissements. Une entreprise peut afficher un bénéfice et manquer d'argent. À l'inverse, une entreprise peut perdre de l'argent comptablement et être solide en trésorerie. D'où l'importance du tableau de flux.",
          "Trois flux : le **flux d'exploitation** (CFO : l'argent généré par l'activité), le **flux d'investissement** (CFI : achats d'usines, d'entreprises, de titres) et le **flux de financement** (CFF : dettes levées ou remboursées, dividendes, rachats d'actions). Le **flux de trésorerie libre** (free cash flow, FCF) = flux d'exploitation − investissements nécessaires (capex). C'est le cash que l'entreprise peut distribuer ou conserver sans nuire à son activité, la base de la valorisation.",
          "Le **besoin en fonds de roulement** (BFR) = stocks + créances clients − dettes fournisseurs. Une entreprise en forte croissance a souvent un BFR croissant : elle doit financer ses stocks et ses clients avant d'être payée. C'est la cause classique des faillites d'entreprises pourtant rentables. À surveiller : une hausse des créances clients plus rapide que le chiffre d'affaires est un signal d'alerte.",
          "Un test simple : comparer le **résultat net** et le **flux d'exploitation** sur plusieurs années. Si le résultat est durablement supérieur au cash généré, la qualité des bénéfices est douteuse (le ratio s'appelle parfois « accruals »). Si le flux d'exploitation est durablement supérieur, les bénéfices sont de bonne qualité.",
        ],
        key: ['FCF = flux d’exploitation − investissements', 'BFR croissant = cash immobilisé', 'Résultat durablement > cash : méfiance'],
      },
      {
        id: 'ef-ratios',
        title: 'Les ratios essentiels',
        body: [
          "Les **ratios de rentabilité** : la **marge nette** (résultat net / chiffre d'affaires), la **marge d'exploitation**, le **ROE** (résultat net / capitaux propres : rendement pour l'actionnaire) et le **ROIC** (résultat d'exploitation après impôt / capital investi : rendement de l'activité, indépendamment du financement). Un ROIC durablement supérieur au coût du capital signe un avantage concurrentiel.",
          "Les **ratios de solidité** : **dette nette / EBITDA** (nombre d'années d'EBITDA pour rembourser : au-dessus de 3-4, la prudence s'impose), **couverture des intérêts** (EBIT / intérêts : en dessous de 3, tension), **ratio de liquidité** (actif courant / passif courant : proche de 1 ou plus pour faire face à court terme). Le **ratio d'endettement** compare dettes et fonds propres.",
          "Les **ratios d'efficacité** : rotation des stocks, délai moyen de paiement des clients (DSO), rotation de l'actif. Les **ratios de valorisation** : PER (cours / bénéfice par action), **EV/EBITDA**, cours / valeur comptable, rendement du FCF (FCF / capitalisation). Ils se comparent aux **concurrents** et à l'**historique**, jamais isolés : un PER de 10 est cher dans un secteur en déclin, un PER de 40 peut être raisonnable pour une croissance de 30 %.",
          "La décomposition **DuPont** explique le ROE : ROE = marge nette × rotation de l'actif × levier financier. Deux entreprises avec un même ROE de 15 % peuvent être très différentes : l'une grâce à une forte marge (luxe), l'autre par une rotation élevée (grande distribution), une troisième par un fort endettement (risqué). Décomposer évite de se faire piéger.",
        ],
        key: ['ROIC vs coût du capital : l’avantage concurrentiel', 'Dette nette / EBITDA et couverture des intérêts : la solidité', 'DuPont : ROE = marge × rotation × levier'],
      },
      {
        id: 'ef-qualite',
        title: 'Qualité des bénéfices et signaux d’alerte',
        body: [
          "Les dirigeants ont une marge de manœuvre comptable : durée d'amortissement, reconnaissance du chiffre d'affaires, provisions, capitalisation de frais de développement, indicateurs « ajustés » (non comptables, qui excluent des charges réelles). Une gestion **agressive** gonfle le résultat à court terme, au détriment de la fiabilité. L'analyste cherche les écarts entre le chiffre officiel et la réalité économique.",
          "Les **signaux d'alerte** classiques : un résultat qui progresse sans le cash correspondant ; des créances ou des stocks qui augmentent plus vite que les ventes ; des changements fréquents de méthode comptable ; des « éléments exceptionnels » qui reviennent chaque année ; des indicateurs ajustés très éloignés du résultat comptable ; un changement inexpliqué de l'auditeur ; des transactions avec des parties liées ; un endettement caché hors bilan.",
          "**Enron** (2001) a utilisé des entités hors bilan pour dissimuler des dettes et gonfler ses résultats : après la révélation, la faillite fut brutale et son auditeur, Arthur Andersen, a disparu. **Wirecard** (2020) a annoncé que près de 1,9 milliard d'euros de trésorerie, supposés sur des comptes en Asie, n'existaient pas : faillite en quelques jours, alors que l'action avait longtemps été portée par des analystes enthousiastes et attaquée par quelques sceptiques.",
          "Leçons : la comptabilité est un **langage**, pas la vérité. L'entreprise **cotée** est surveillée, mais la fraude arrive. La meilleure protection est la **cohérence** : du cash qui correspond aux bénéfices, une dette claire, un modèle économique compréhensible. Et si l'on ne comprend pas comment l'entreprise gagne de l'argent, ce n'est pas un bon signe pour l'investir.",
        ],
        key: ['Indicateurs ajustés : lire la réconciliation avec le résultat comptable', 'Enron (2001), Wirecard (2020)', 'Cohérence cash / bénéfices'],
      },
      {
        id: 'ef-resultats',
        title: 'Lire une publication de résultats',
        body: [
          "À chaque publication trimestrielle, trois éléments comptent : le **chiffre d'affaires** et le **bénéfice par action** (BPA) comparés aux attentes des analystes (le « consensus »), et les **perspectives** (guidance) pour la suite. Le cours réagit rarement au chiffre en soi : il réagit à l'**écart avec les attentes**. Un très bon résultat, inférieur à des attentes encore plus élevées, peut faire baisser le titre.",
          "Un bon réflexe de lecture : (1) le chiffre d'affaires croît-il en volume ou seulement par les prix, les acquisitions ou les effets de change ? (2) les marges progressent-elles ? (3) la trésorerie suit-elle ? (4) la dette évolue-t-elle ? (5) quelles sont les explications de la direction sur les écarts ? (6) la guidance est-elle relevée, maintenue, abaissée ? La **conférence téléphonique** qui suit la publication apporte souvent des informations qualitatives importantes.",
          "Le simulateur de résultats de l'Académie (module Analyse d'entreprise) illustre ce mécanisme de surprise. Pense aussi au **calendrier** : les publications sont des moments de forte volatilité, ce qui explique le prix élevé des options avant cette date (la volatilité implicite) et leur chute après (« vol crush »).",
          "Pour lire les comptes d'une société américaine, les documents officiels sont publics sur le site de la SEC : le **10-K** (rapport annuel), le **10-Q** (trimestriel), le **8-K** (événements importants). En France, les « documents d'enregistrement universel » sont sur le site de l'AMF. Un bon exercice : lire la section « Facteurs de risque » d'un 10-K d'une entreprise que tu suis.",
        ],
        tool: 'earnings',
        key: ['Le cours réagit à l’écart avec le consensus', 'Guidance = perspectives données par la direction', '10-K, 10-Q, 8-K : sources officielles'],
      },
    ],
    quiz: [
      { q: 'L’égalité comptable fondamentale est…', options: ['Actif = Dettes + Capitaux propres', 'Actif = Résultat net', 'Passif = Chiffre d’affaires', 'Capitaux propres = Dettes'], answer: 0, why: 'Ce que l’entreprise possède est financé par des dettes ou par des fonds propres.' },
      { q: 'Le free cash flow est…', options: ['Le résultat net', 'Le flux d’exploitation moins les investissements nécessaires', 'Le chiffre d’affaires moins les impôts', 'Le dividende versé'], answer: 1, why: 'C’est l’argent réellement disponible après avoir financé l’activité et ses investissements.' },
      { q: 'Une entreprise rentable peut-elle faire faillite ?', options: ['Non, jamais', 'Oui, par manque de trésorerie (BFR, dettes à échéance)', 'Oui, mais seulement si elle est cotée', 'Seulement en cas de fraude'], answer: 1, why: 'Le bénéfice est comptable : sans cash pour payer fournisseurs et dettes, la faillite est possible.' },
      { q: 'Quel ratio mesure le rendement de l’activité indépendamment de la façon de la financer ?', options: ['ROE', 'ROIC', 'PER', 'Marge brute'], answer: 1, why: 'Le ROIC rapporte le résultat d’exploitation après impôt au capital investi, quelle que soit la part de dette.' },
      { q: 'Dette nette / EBITDA de 6 signifie…', options: ['Un endettement très prudent', 'Environ 6 ans d’EBITDA pour rembourser : endettement élevé', 'Une marge de 6 %', 'Un dividende élevé'], answer: 1, why: 'Au-dessus de 3 à 4, l’endettement devient une source de risque.' },
      { q: 'Pourquoi un bon résultat peut-il faire baisser le cours ?', options: ['Les marchés sont irrationnels', 'Il peut être inférieur aux attentes (consensus) ou à la guidance espérée', 'Les dividendes baissent', 'C’est interdit'], answer: 1, why: 'Le cours intègre déjà les attentes : seule la surprise fait bouger le prix.' },
    ],
  },

  /* ============================ VALORISATION ============================ */
  {
    part: 'Finance d’entreprise',
    id: 'valorisation-dcf',
    title: 'Valorisation : DCF et multiples',
    level: 'Avancé',
    minutes: 60,
    intro: "Combien vaut une entreprise ? Deux grandes méthodes : actualiser les flux futurs (DCF) ou comparer avec des entreprises similaires (multiples). Tu apprends les deux, leurs pièges, et surtout à raisonner en fourchettes.",
    lessons: [
      {
        id: 'va-principe',
        title: 'Valeur d’entreprise et valeur des fonds propres',
        body: [
          "Distinguer deux notions. La **capitalisation boursière** (market cap) = cours × nombre d'actions : la valeur des seuls actionnaires. La **valeur d'entreprise** (EV, enterprise value) = capitalisation + dette nette + intérêts minoritaires : la valeur de l'activité, pour tous ceux qui la financent. Pour acheter toute l'entreprise, on paie l'EV (on rachète aussi la dette, on récupère la trésorerie).",
          "La **dette nette** = dettes financières − trésorerie. Une entreprise de 100 de capitalisation avec 50 de dette et 20 de cash a une EV de 130. L'EV est la bonne base pour comparer des entreprises à structures financières différentes : on rapporte l'EV à l'EBITDA, au chiffre d'affaires ou aux flux, des indicateurs qui précèdent le coût de la dette.",
          "Deux familles de méthodes. La valorisation **intrinsèque** : on estime les flux de trésorerie futurs que l'entreprise va générer et on les actualise (**DCF**). La valorisation **relative** : on observe ce que le marché paie pour des entreprises comparables et on l'applique (**multiples**). Les deux se complètent : le DCF force à expliciter les hypothèses, les multiples ancrent dans le réel.",
          "Rappel essentiel : toute valorisation est un **jugement**, pas un résultat. Aswath Damodaran, professeur reconnu de la valorisation, insiste : une valeur est une **histoire** (sur la croissance, les marges, les risques) traduite en chiffres. Si l'histoire change, la valeur change. Le bon réflexe : écrire l'histoire avant les chiffres.",
        ],
        key: ['EV = capitalisation + dette nette + minoritaires', 'Intrinsèque (DCF) vs relative (multiples)', 'Une valorisation est une histoire chiffrée'],
      },
      {
        id: 'va-dcf',
        title: 'Le DCF pas à pas',
        body: [
          "Étape 1 : **projeter les flux de trésorerie disponibles** (FCF) sur 5 à 10 ans : chiffre d'affaires, marge d'exploitation, impôts, investissements, BFR. Étape 2 : choisir le **taux d'actualisation** (le WACC, coût moyen pondéré du capital, voir module suivant). Étape 3 : calculer la **valeur terminale**, la valeur de tout ce qui vient après l'horizon de projection. Étape 4 : tout actualiser, additionner pour obtenir l'EV, retrancher la dette nette pour obtenir la valeur des fonds propres, diviser par le nombre d'actions.",
          "La **valeur terminale** par la méthode de Gordon-Shapiro : VT = FCF_n × (1 + g) / (WACC − g), où g est la croissance perpétuelle. Elle doit rester **inférieure à la croissance de l'économie** (souvent 2-3 %), sinon l'entreprise finirait par dépasser le PIB. Une alternative : VT = EBITDA final × un multiple de sortie. Dans les deux cas, la valeur terminale représente souvent **60 à 80 %** de la valeur totale.",
          "Cela signifie que le DCF est dominé par des hypothèses lointaines et incertaines. La **sensibilité** est forte : si le WACC passe de 9 % à 8 %, la valeur peut augmenter de 15-25 %. Une bonne pratique est de présenter une **table de sensibilité** (WACC × croissance terminale) plutôt qu'un chiffre unique. Le simulateur ci-dessous le fait : change les paramètres et observe.",
          "Erreurs fréquentes : projeter des taux de croissance élevés pour toujours ; oublier les investissements nécessaires à la croissance (une croissance sans capex est fantaisiste) ; utiliser un WACC trop faible pour une entreprise risquée ; mélanger flux avant dette (FCF à l'entreprise) avec un taux après dette ; oublier de soustraire la dette nette. Un DCF qui donne exactement le cours actuel a probablement été réglé pour cela.",
        ],
        tool: 'dcf',
        key: ['Flux → WACC → valeur terminale → EV → fonds propres', 'VT = FCF × (1+g) / (WACC − g)', 'La valeur terminale pèse 60 à 80 % : toujours une table de sensibilité'],
      },
      {
        id: 'va-multiples',
        title: 'Les multiples et les comparables',
        body: [
          "Un **multiple** rapporte un prix à un indicateur : le **PER** (cours / BPA) pour les actions, **EV/EBITDA**, **EV/chiffre d'affaires**, **cours / valeur comptable** (banques), **EV/FCF**. L'idée : si des entreprises comparables se négocient à 12 fois l'EBITDA, une entreprise similaire devrait valoir environ 12 fois le sien. Simple, rapide, ancré sur le marché réel.",
          "Les **comparables** doivent l'être vraiment : même secteur, même taille, même croissance, mêmes marges, même risque, même zone géographique. Comparer le PER d'une banque à celui d'une entreprise de logiciels n'a aucun sens. Une entreprise qui croît plus vite, avec de meilleures marges, mérite **un multiple plus élevé** ; c'est pourquoi le **PEG** (PER / croissance du bénéfice) tente de corriger.",
          "Le choix du multiple dépend du contexte : le **PER** pour des entreprises stables et profitables ; l'**EV/EBITDA** pour comparer des sociétés à structures de capital et de fiscalité différentes ; l'**EV/CA** pour des entreprises en croissance pas encore rentables (avec prudence) ; le **P/B** pour les banques et assureurs ; le **FCF yield** pour juger la générosité du cash. L'**actif net réévalué** convient aux holdings et à l'immobilier.",
          "Les pièges : le marché peut être **globalement cher ou bon marché** (tous les comparables sont surévalués, la bulle internet de 1999-2000 : des valorisations à plusieurs dizaines de fois le chiffre d'affaires) ; les bénéfices **cycliques** (un PER bas au sommet d'un cycle est souvent un piège) ; les **éléments non récurrents**. La relation entre multiples et fondamentaux est la clé : un multiple élevé se justifie par une croissance élevée et un fort ROIC.",
        ],
        tool: 'valuation',
        key: ['PER, EV/EBITDA, EV/CA, P/B, FCF yield', 'Comparer ce qui est comparable', 'Un PER bas au sommet du cycle est souvent un piège'],
      },
      {
        id: 'va-pieges',
        title: 'Pièges, biais et fourchettes',
        body: [
          "Les valorisations sont contaminées par des **biais** : l'**ancrage** sur le cours actuel (on règle le modèle pour retrouver le prix), le **biais de confirmation** (on cherche les hypothèses qui valident l'envie d'acheter), l'**excès de confiance** dans les projections (la précision d'un tableur donne une fausse impression de certitude). Les entreprises de croissance, dont la valeur dépend de flux très lointains, sont les plus sujettes à des écarts énormes entre analystes.",
          "Une **marge de sécurité** (Benjamin Graham, repris par Warren Buffett) : n'acheter que si le prix est nettement inférieur à la valeur estimée, pour absorber les erreurs d'estimation. Si la valeur estimée est 100 et que le cours est de 60, l'erreur d'estimation peut être importante sans que l'investissement soit perdant. Cette logique **compense** l'incertitude plutôt que de prétendre la supprimer.",
          "Une démarche prudente consiste à construire **trois scénarios** (pessimiste, central, optimiste), à leur attribuer des probabilités et à calculer une valeur espérée. Le but n'est pas de deviner le futur, mais de comprendre **ce qui doit être vrai** pour que le prix actuel soit justifié : c'est ce que fait la **valorisation inversée** (reverse DCF) : à quel taux de croissance le marché valorise-t-il l'entreprise ?",
          "Enfin, valeur et prix sont différents. Une entreprise peut rester **sous-évaluée ou surévaluée** pendant des années. « Le marché peut rester irrationnel plus longtemps que vous ne pouvez rester solvable », dit-on (attribué à Keynes). Une valorisation donne une **direction** et une **discipline**, pas un moment d'entrée.",
        ],
        key: ['Marge de sécurité contre l’erreur d’estimation', 'Scénarios et valorisation inversée', 'Valeur ≠ prix : le marché peut se tromper longtemps'],
      },
    ],
    quiz: [
      { q: 'Capitalisation 100, dette 50, trésorerie 20. La valeur d’entreprise est…', options: ['70', '100', '130', '170'], answer: 2, why: 'EV = capitalisation + dette nette = 100 + (50 − 20) = 130.' },
      { q: 'Dans un DCF, la valeur terminale représente en général…', options: ['Moins de 10 % de la valeur', '60 à 80 % de la valeur', 'Exactement la moitié', 'Aucune valeur'], answer: 1, why: 'Les flux lointains pèsent lourd, d’où l’importance d’une table de sensibilité.' },
      { q: 'Pour une valeur terminale par Gordon-Shapiro, la croissance perpétuelle g doit être…', options: ['Supérieure au WACC', 'Inférieure au WACC et raisonnable (≈ croissance de l’économie)', 'Toujours égale à 10 %', 'Négative'], answer: 1, why: 'Si g ≥ WACC la formule explose ; et une croissance perpétuelle supérieure à l’économie est irréaliste.' },
      { q: 'Quel multiple est le plus adapté pour comparer des entreprises à endettements très différents ?', options: ['PER', 'EV/EBITDA', 'Cours / valeur comptable', 'Dividende / cours'], answer: 1, why: 'L’EV et l’EBITDA précèdent le coût de la dette, donc la structure financière influence moins le résultat.' },
      { q: 'La marge de sécurité de Graham consiste à…', options: ['Acheter sans analyser', 'N’acheter que si le prix est nettement inférieur à la valeur estimée', 'Diversifier en 100 titres', 'Utiliser un stop-loss'], answer: 1, why: 'Elle protège contre les erreurs d’estimation inévitables.' },
      { q: 'Un PER très bas au sommet d’un cycle économique est souvent…', options: ['Une aubaine garantie', 'Un piège : les bénéfices sont au maximum et vont baisser', 'Sans signification', 'Un signe de faible risque'], answer: 1, why: 'Les bénéfices cycliques sont gonflés au sommet, ce qui fait paraître le PER bas.' },
    ],
  },

  /* ============================ COUT DU CAPITAL ============================ */
  {
    part: 'Finance d’entreprise',
    id: 'cout-capital',
    title: 'Coût du capital et structure financière',
    level: 'Avancé',
    minutes: 55,
    intro: "Chaque euro financé par l'entreprise a un coût : celui des prêteurs et celui des actionnaires. Savoir le calculer permet de juger si une entreprise crée de la valeur, et de comprendre pourquoi la dette est à la fois un levier et un danger.",
    lessons: [
      {
        id: 'cc-wacc',
        title: 'Le coût moyen pondéré du capital (WACC)',
        body: [
          "L'entreprise se finance par des **dettes** et des **fonds propres**. Chaque source a un coût. Le **coût de la dette** est le taux auquel elle emprunte (par exemple 5 %). Les intérêts étant déductibles des impôts, le coût **après impôt** est plus faible : 5 % × (1 − 25 %) = 3,75 %. Le **coût des fonds propres** est le rendement que les actionnaires exigent pour porter le risque : il est plus élevé que celui de la dette, car les actionnaires passent après les prêteurs.",
          "Le **WACC** (weighted average cost of capital) pondère les deux : WACC = E/(D+E) × Ke + D/(D+E) × Kd × (1 − t). Exemple : 70 % de fonds propres à 10 %, 30 % de dette à 3,75 % après impôt : WACC = 0,7 × 10 % + 0,3 × 3,75 % = 8,1 %. C'est le rendement minimum que doivent dégager les projets de l'entreprise, et le taux d'actualisation du DCF.",
          "Le **coût des fonds propres** s'estime par le **CAPM** : Ke = r_f + β × prime de risque. Avec un taux sans risque de 4 %, un bêta de 1,2 et une prime de risque de 5 % : Ke = 4 % + 1,2 × 5 % = 10 %. Les pondérations utilisent les **valeurs de marché** (capitalisation boursière et valeur de la dette), pas les valeurs comptables.",
          "Une entreprise **crée de la valeur** quand son ROIC dépasse son WACC : elle gagne plus que ce que coûtent ses financements. Quand ROIC < WACC, elle **détruit** de la valeur même si elle affiche un bénéfice comptable. C'est le cœur de l'idée de **valeur économique ajoutée** (EVA) : le bénéfice comptable ignore le coût des fonds propres, que l'on ne voit dans aucun compte.",
        ],
        key: ['Kd après impôt = Kd × (1 − t)', 'WACC = pondération du coût de la dette et des fonds propres', 'Création de valeur si ROIC > WACC'],
      },
      {
        id: 'cc-mm',
        title: 'Modigliani-Miller et la structure financière',
        body: [
          "Quelle est la bonne proportion de dette ? En 1958, **Modigliani et Miller** (prix Nobel 1985 et 1990) démontrent un résultat célèbre : dans un monde **parfait** (sans impôts, sans faillite, sans frais, avec une information égale), la valeur d'une entreprise **ne dépend pas** de sa structure financière. Remplacer des fonds propres par de la dette ne crée pas de valeur : le coût des fonds propres augmente exactement pour compenser le risque supplémentaire. La valeur vient des actifs, pas de la façon de les financer.",
          "Dans le monde réel, deux éléments font bouger ce résultat. D'un côté, l'**avantage fiscal de la dette** : les intérêts sont déductibles, ce qui réduit l'impôt et augmente la valeur. De l'autre, les **coûts de faillite et de détresse financière** : plus la dette est élevée, plus le risque de ne pas pouvoir rembourser augmente, avec des coûts réels (perte de clients, de fournisseurs, d'employés, frais juridiques).",
          "La **théorie du compromis** (trade-off) : il existe une dette optimale où l'avantage fiscal marginal égale le coût marginal de détresse. La **théorie de l'ordre de financement** (pecking order) : les entreprises préfèrent financer par leurs bénéfices, puis par la dette, puis en dernier recours par l'émission d'actions (qui envoie un signal négatif : « la direction pense que l'action est chère »).",
          "En pratique, les secteurs stables avec des flux prévisibles (services publics, distribution) supportent davantage de dette. Les secteurs volatils ou de croissance (technologie, biotechnologie) en utilisent peu. Observer le ratio **dette nette / EBITDA** par secteur donne une bonne idée de la norme. Un levier trop élevé rend l'entreprise fragile aux ralentissements, aux hausses de taux et aux refinancements.",
        ],
        key: ['M&M : sans frictions, la structure n’influence pas la valeur', 'Avantage fiscal vs coûts de faillite : le compromis', 'Dette modérée pour les activités stables'],
      },
      {
        id: 'cc-levier',
        title: 'Effet de levier et risque',
        body: [
          "Le **levier financier** amplifie le rendement des actionnaires. Exemple : une entreprise investit 100 dans un actif qui rapporte 10 % (10 par an). Financée 100 % par fonds propres : rendement de 10 %. Financée par 50 de dette à 5 % (intérêts 2,5) et 50 de fonds propres : résultat 7,5 pour 50 investis, soit **15 %**. Le levier a augmenté le rendement… tant que l'actif rapporte plus que le coût de la dette.",
          "Si l'actif ne rapporte que 2 %, le résultat est 2 − 2,5 = −0,5 pour 50 : **−1 %**. Avec 100 % de fonds propres, le rendement aurait été de +2 %. Le levier **amplifie dans les deux sens**. Et surtout, la dette doit être remboursée quoi qu'il arrive, contrairement aux dividendes. Les **covenants** (clauses des contrats de dette) peuvent exiger un remboursement anticipé si certains ratios se dégradent.",
          "Le **levier opérationnel** est un autre type d'amplification : les entreprises à coûts fixes élevés (compagnies aériennes, usines, logiciels une fois développés) voient leur résultat varier beaucoup plus que leurs ventes. **Levier opérationnel × levier financier** donne le risque total pour l'actionnaire. Une entreprise à forts coûts fixes ne devrait pas s'endetter fortement.",
          "Les crises d'endettement sont un classique : quand les taux montent ou que l'activité ralentit, les entreprises fortement endettées souffrent en premier (2008, 2020, 2022-2023). Pour l'investisseur, l'endettement est un **facteur de qualité** : les entreprises à faible dette survivent aux crises et en profitent pour racheter des concurrents en difficulté.",
        ],
        key: ['Le levier amplifie gains et pertes', 'Levier opérationnel × levier financier', 'Les covenants peuvent précipiter la crise'],
      },
      {
        id: 'cc-van',
        title: 'Décider d’un investissement : VAN et TRI',
        body: [
          "Un projet d'investissement coûte aujourd'hui et rapporte plus tard. La **valeur actuelle nette** (VAN) = somme des flux futurs actualisés au coût du capital − investissement initial. Si **VAN > 0**, le projet crée de la valeur et doit être accepté ; si VAN < 0, il détruit de la valeur. C'est la règle de décision de référence en finance d'entreprise : elle tient compte du **temps** et du **risque** (via le taux).",
          "Le **taux de rendement interne** (TRI) est le taux d'actualisation pour lequel la VAN est nulle. Règle : accepter si TRI > coût du capital. Les deux critères coïncident pour un projet simple, mais **diffèrent** dans certains cas : projets exclusifs de tailles différentes (la VAN est le bon critère), flux alternant gains et pertes (plusieurs TRI possibles). Le **délai de récupération** (payback) est simple mais ignore l'actualisation et les flux au-delà du seuil.",
          "Les **flux pertinents** sont les flux **incrémentaux** : seuls comptent les flux supplémentaires causés par le projet (on ignore les coûts passés irrécupérables, les « sunk costs ») et on inclut le BFR, les impôts, les coûts d'opportunité (par exemple, le terrain déjà détenu aurait pu être loué). Les erreurs de flux sont plus fréquentes que les erreurs de taux.",
          "Le simulateur ci-dessous te permet de faire varier le taux d'actualisation et de voir la VAN passer de positive à négative, avec le TRI au point de croisement. Dans la réalité, les décisions utilisent aussi l'**analyse de scénarios**, les **options réelles** (la flexibilité de reporter, d'étendre ou d'abandonner un projet a de la valeur) et le **rationnement du capital** (les ressources sont limitées).",
        ],
        tool: 'npv',
        key: ['VAN > 0 : le projet crée de la valeur', 'TRI > coût du capital : même verdict pour un projet simple', 'Seuls comptent les flux incrémentaux'],
      },
      {
        id: 'cc-div',
        title: 'Dividendes, rachats d’actions et allocation du capital',
        body: [
          "Quand l'entreprise génère du cash, elle a quatre choix : **réinvestir** dans l'activité, **acquérir** d'autres entreprises, **rembourser sa dette**, ou **distribuer** aux actionnaires (dividendes ou rachats d'actions). L'**allocation du capital** est l'une des décisions les plus importantes des dirigeants, et l'un des meilleurs critères pour juger leur qualité.",
          "Un **dividende** verse du cash régulièrement : apprécié des investisseurs de rendement, il est souvent **rigide** (une baisse envoie un signal négatif). Un **rachat d'actions** réduit le nombre d'actions, augmentant mécaniquement le bénéfice par action et la part de chaque actionnaire restant ; il est flexible et souvent plus efficace fiscalement dans certains pays. Aux États-Unis, les rachats dépassent depuis des années les dividendes pour les grandes sociétés.",
          "Selon Modigliani-Miller, en monde parfait, la politique de dividende n'influence pas la valeur : verser un dividende diminue le cours du même montant. En réalité, les dividendes signalent une **confiance** de la direction, disciplinent les dirigeants (le cash distribué ne peut plus être gaspillé en acquisitions douteuses) et conviennent à une clientèle particulière. Mais **racheter ses actions à un prix trop élevé** détruit de la valeur : un rachat est un investissement dans sa propre entreprise.",
          "Pour évaluer un dirigeant, regarde : le ROIC des investissements passés, le prix payé lors des acquisitions, les rachats d'actions réalisés plus cher ou moins cher que la valeur, la politique d'endettement. Un bon allocateur de capital (Buffett insiste sur le sujet dans ses lettres annuelles) peut transformer une entreprise médiocre en entreprise exceptionnelle sur le long terme.",
        ],
        key: ['Quatre usages du cash : réinvestir, acquérir, rembourser, distribuer', 'Rachat : bon seulement si le prix est inférieur à la valeur', 'Allocation du capital = critère clé de qualité des dirigeants'],
      },
    ],
    quiz: [
      { q: 'Dette à 6 %, impôt de 25 %. Le coût de la dette après impôt est…', options: ['6 %', '4,5 %', '1,5 %', '7,5 %'], answer: 1, why: '6 % × (1 − 0,25) = 4,5 % : les intérêts sont déductibles.' },
      { q: 'Taux sans risque 4 %, bêta 1,2, prime de risque 5 %. Le coût des fonds propres selon le CAPM est…', options: ['6 %', '9 %', '10 %', '12 %'], answer: 2, why: '4 % + 1,2 × 5 % = 10 %.' },
      { q: 'Une entreprise détruit de la valeur quand…', options: ['Son bénéfice baisse', 'Son ROIC est inférieur à son WACC', 'Elle verse un dividende', 'Elle emprunte'], answer: 1, why: 'Elle rapporte moins que ce que coûtent ses financements (dette et fonds propres).' },
      { q: 'Dans le monde parfait de Modigliani-Miller (sans impôts ni faillite), la valeur de l’entreprise…', options: ['Augmente avec la dette', 'Diminue avec la dette', 'Ne dépend pas de la structure financière', 'Dépend du dividende uniquement'], answer: 2, why: 'La valeur vient des actifs. Le coût des fonds propres augmente pour compenser le levier.' },
      { q: 'La règle de décision de la VAN est…', options: ['Accepter si VAN < 0', 'Accepter si VAN > 0', 'Accepter si délai de récupération < 10 ans', 'Choisir le projet le plus cher'], answer: 1, why: 'Une VAN positive signifie que le projet rapporte plus que le coût du capital.' },
      { q: 'Un rachat d’actions détruit de la valeur quand…', options: ['Il réduit le nombre d’actions', 'L’entreprise rachète à un prix supérieur à la valeur de l’action', 'Il est financé par du cash', 'Il augmente le BPA'], answer: 1, why: 'Payer plus que la valeur transfère de la richesse des actionnaires qui restent vers ceux qui vendent.' },
    ],
  },

  /* ============================ M&A ET LBO ============================ */
  {
    part: 'Finance d’entreprise',
    id: 'fusions-lbo',
    title: 'Fusions-acquisitions et LBO',
    level: 'Avancé',
    minutes: 55,
    intro: "Acheter une entreprise est la décision financière la plus risquée qu'un dirigeant puisse prendre. Tu comprends pourquoi les acquisitions se font, pourquoi beaucoup échouent, et comment fonctionne un rachat avec effet de levier.",
    lessons: [
      {
        id: 'ma-motifs',
        title: 'Pourquoi acquérir une entreprise ?',
        body: [
          "Les raisons avancées : les **synergies de coûts** (fermer des doublons, négocier plus fort avec les fournisseurs), les **synergies de revenus** (vendre plus avec un portefeuille élargi), l'**accès à un marché** ou à une technologie, l'**intégration verticale** (contrôler un fournisseur ou un distributeur), la **diversification**, et la **consolidation** d'un secteur pour augmenter le pouvoir de marché. Les opérations peuvent être **horizontales** (concurrents), **verticales** ou **conglomérales** (activités sans lien).",
          "L'acheteur paie une **prime de contrôle** par rapport au cours de bourse, de l'ordre de **20 à 40 %** dans de nombreuses opérations. Cette prime ne se justifie que si les synergies, une fois actualisées, la dépassent. Règle : **valeur pour l'acquéreur = valeur autonome de la cible + valeur des synergies**. Le prix maximal à payer est la valeur autonome plus la **totalité** des synergies ; payer plus, c'est transférer toute la valeur aux actionnaires de la cible.",
          "Les motifs **douteux** : la croissance pour la croissance (la taille augmente, pas forcément la valeur), la diversification (les actionnaires peuvent diversifier eux-mêmes à moindre coût), l'**ego** et la rémunération des dirigeants liée à la taille, les acquisitions pour « sauver » le BPA par une astuce comptable. Une prime pour une cible dont les synergies sont floues est un signal d'alerte.",
          "Les modes de paiement : en **numéraire** (financé par cash ou dette), en **actions** (échange de titres) ou mixte. Payer en actions partage le risque d'intégration avec les actionnaires de la cible ; payer en cash l'envoie à l'acquéreur. Une acquisition en actions par une entreprise dont le titre est surévalué est un signal de la direction (« notre action est chère »).",
        ],
        key: ['Prime de contrôle typique : 20-40 %', 'Prix maximal = valeur autonome + synergies', 'Motifs douteux : taille, ego, diversification'],
      },
      {
        id: 'ma-echecs',
        title: 'Pourquoi tant d’opérations déçoivent',
        body: [
          "Les études académiques et de cabinets de conseil montrent depuis des décennies qu'une **majorité d'acquisitions n'atteint pas ses objectifs** et que, en moyenne, les **actionnaires de la cible gagnent** (grâce à la prime) tandis que ceux de l'acquéreur obtiennent des résultats **moyens ou décevants**. Les raisons : prix trop élevé, synergies surestimées, intégration difficile, choc des cultures, départ des talents et clients.",
          "Cas célèbres. **AOL / Time Warner** (annoncée en 2000, environ 165 milliards de dollars) : la fusion du web et des médias traditionnels, au sommet de la bulle internet ; dépréciation de près de 100 milliards de dollars en 2002. **Daimler / Chrysler** (1998) : « fusion entre égaux » qui a viré à un échec d'intégration, Chrysler étant cédée en 2007 pour une fraction du prix payé. Ces exemples montrent la **malédiction du vainqueur** : celui qui gagne l'enchère est souvent celui qui a le plus surestimé la valeur.",
          "Les opérations réussies partagent souvent des traits : **logique stratégique claire**, **prix discipliné** (la direction accepte de renoncer), synergies **concrètes et chiffrées**, plan d'intégration préparé, entreprises de culture compatible. Les acquisitions « bolt-on » de petites sociétés dans un domaine connu réussissent plus souvent que les méga-fusions.",
          "Pour l'investisseur en bourse : quand une entreprise annonce une grosse acquisition, **le cours de l'acquéreur baisse souvent** le jour de l'annonce : le marché estime que le prix est trop élevé. Lire la présentation aux investisseurs : synergies chiffrées ? Calendrier ? Dette supplémentaire ? Le **goodwill** (écart d'acquisition) au bilan est le montant payé au-delà de la valeur comptable des actifs : en cas d'échec, il est déprécié, ce qui peut entraîner de très lourdes pertes comptables.",
        ],
        key: ['La malédiction du vainqueur', 'AOL / Time Warner, Daimler / Chrysler', 'Goodwill : déprécié en cas d’échec'],
      },
      {
        id: 'ma-opa',
        title: 'OPA, OPE et défenses',
        body: [
          "Une **offre publique d'achat** (OPA) est une proposition d'acheter les actions d'une société cotée, directement auprès des actionnaires, à un prix fixé (souvent avec prime) ; une **offre publique d'échange** (OPE) propose des actions de l'acquéreur en échange. L'offre est **amicale** si le conseil d'administration la soutient, **hostile** sinon. Les régulateurs (AMF en France, SEC aux États-Unis, autorités de concurrence) encadrent la procédure.",
          "Les **défenses anti-OPA** : la **poison pill** (droit de souscrire à des actions à prix réduit qui dilue le raider), le **chevalier blanc** (un acquéreur plus amical), le **Pac-Man** (la cible attaque l'assaillant), l'**actions à droits de vote double**, les clauses de parachute doré. Elles protègent les dirigeants mais peuvent protéger aussi les actionnaires en obtenant un meilleur prix, ou nuire à l'actionnaire en bloquant une offre avantageuse.",
          "L'**arbitrage de fusion** (merger arbitrage) : quand une acquisition est annoncée à 50 $ par action, le cours de la cible se place un peu en dessous (par exemple 48,50 $), car il existe un risque que l'opération échoue (refus des autorités de concurrence, des actionnaires, difficulté de financement). L'écart (le « spread ») rémunère ce risque. Des fonds spécialisés tentent de capter ce spread : gains modestes en général, mais **pertes brutales** en cas d'échec.",
          "Le **contrôle des concentrations** : les autorités de concurrence peuvent bloquer ou conditionner une opération qui réduirait trop la concurrence (cessions d'actifs imposées, par exemple). Ces procédures peuvent durer plus d'un an pour les opérations d'envergure et expliquent le spread sur la cible.",
        ],
        key: ['OPA = offre en numéraire ; OPE = offre en titres', 'Poison pill, chevalier blanc, Pac-Man', 'Spread d’arbitrage = risque d’échec de l’opération'],
      },
      {
        id: 'ma-lbo',
        title: 'Le LBO : racheter avec de la dette',
        body: [
          "Un **LBO** (leveraged buy-out) est le rachat d'une entreprise financé en grande partie par de la **dette** (souvent 50 à 70 % du prix), le reste étant apporté en fonds propres par un fonds de **private equity** (KKR, Blackstone, Carlyle, Cinven…). La dette est ensuite remboursée par les **flux de trésorerie de l'entreprise rachetée**. Au bout de 4 à 7 ans, le fonds revend l'entreprise (à un industriel, à un autre fonds ou en bourse) et empoche la plus-value.",
          "Trois **sources de création de valeur** : (1) la **croissance** de l'EBITDA (ventes, marges), (2) le **désendettement** (le cash généré rembourse la dette, ce qui augmente la valeur des fonds propres même si l'EV ne bouge pas), (3) l'évolution du **multiple** (acheter à 8 fois l'EBITDA et revendre à 10 fois). Le levier amplifie le rendement : avec 5 fois l'EBITDA en dette, un gain modeste de l'EV devient un TRI élevé pour les fonds propres.",
          "Les cibles idéales : entreprises à **flux prévisibles et stables**, peu d'investissements nécessaires, marges décentes, position de marché solide, équipe de direction compétente, potentiel d'amélioration opérationnelle. Les cibles risquées : cycliques, très gourmandes en capex, dépendantes d'un client. Le simulateur te montre la mécanique : change le levier, le multiple de sortie, la croissance, et regarde le TRI.",
          "Les risques : un **levier trop élevé** rend l'entreprise fragile à une baisse d'activité ou à une hausse des taux (la dette est souvent à taux variable) ; les **covenants** ; le **refinancement** à l'échéance. **Toys R Us** (rachetée en 2005 par un consortium, faillite en 2017 sous le poids d'une dette très lourde) est un cas d'école. À l'inverse, des LBO bien menés ont redressé des entreprises. Le débat : création de valeur réelle (amélioration opérationnelle) ou simple ingénierie financière et fiscale ?",
        ],
        tool: 'lbo',
        key: ['Dette 50-70 % du prix, remboursée par le cash de la cible', 'Valeur : croissance + désendettement + multiple', 'Levier trop élevé : Toys R Us (faillite 2017)'],
      },
      {
        id: 'ma-actionnaire',
        title: 'Ce que cela change pour un investisseur',
        body: [
          "Pour l'actionnaire d'une **cible**, une offre est une bonne nouvelle : prime de 20 à 40 %. Mais il faut juger si l'offre est **suffisante** (certains actionnaires refusent un prix inférieur à la valeur intrinsèque) et rester attentif au risque d'échec. Si l'opération tombe, le cours retombe souvent au niveau précédent.",
          "Pour l'actionnaire d'un **acquéreur**, le message est plus nuancé. Regarder : (1) le **prix payé** par rapport aux synergies chiffrées ; (2) l'**effet sur le bénéfice par action** (relutif ou dilutif) et sur le ROIC ; (3) l'**endettement** ajouté ; (4) l'historique du dirigeant en matière d'acquisitions. Une relution du BPA ne prouve pas la création de valeur : on peut augmenter le BPA en s'endettant à bas coût pour acheter cher.",
          "Les **spin-offs** (scission d'une activité distribuée aux actionnaires) fournissent une autre perspective : des études montrent que les entités scindées surperforment parfois, car elles gagnent en autonomie et en clarté. Les **sociétés en cours de restructuration** ou les cibles de fonds activistes (qui entrent au capital pour pousser à des changements) sont aussi des situations spéciales. Ce sont des terrains d'**événements** : la valeur se crée autour d'une décision.",
          "En résumé : la finance d'entreprise donne un langage pour juger les décisions des dirigeants. **Réinvestir, acquérir, rembourser, distribuer** : à chaque fois, la question est la même, **est-ce que cela rapporte plus que le coût du capital ?** Armé de cela, les communiqués et les présentations aux investisseurs deviennent beaucoup plus lisibles.",
        ],
        key: ['Cible : prime mais risque d’échec', 'Acquéreur : prix payé, synergies, dette, historique', 'BPA relutif ≠ création de valeur'],
      },
    ],
    quiz: [
      { q: 'Le prix maximal raisonnable à payer pour une cible est…', options: ['Sa valeur autonome seule', 'Sa valeur autonome plus la totalité des synergies', 'Le double de son cours', 'Sa valeur comptable'], answer: 1, why: 'Au-delà, tout le gain des synergies et plus est transféré aux actionnaires de la cible.' },
      { q: 'La malédiction du vainqueur désigne…', options: ['Le fait que le gagnant d’une enchère est souvent celui qui a le plus surestimé la valeur', 'Une taxe sur les fusions', 'Une clause de non-concurrence', 'Un dividende exceptionnel'], answer: 0, why: 'Dans une enchère concurrentielle, le plus optimiste paie souvent trop.' },
      { q: 'Dans un LBO, la dette est généralement remboursée grâce…', options: ['À de nouveaux actionnaires', 'Aux flux de trésorerie de l’entreprise rachetée', 'À une subvention', 'Au fonds de private equity chaque année'], answer: 1, why: 'La cible rembourse elle-même la dette utilisée pour son rachat.' },
      { q: 'Un spread d’arbitrage de fusion rémunère…', options: ['Le risque que l’opération échoue', 'Les frais de courtage', 'Le dividende', 'L’inflation'], answer: 0, why: 'La cible cote sous le prix d’offre tant que l’opération n’est pas certaine.' },
      { q: 'Le goodwill d’une acquisition ratée est…', options: ['Maintenu à vie', 'Déprécié, ce qui peut créer une lourde perte comptable', 'Distribué aux actionnaires', 'Annulé sans effet'], answer: 1, why: 'Il représente le sur-prix payé : si la valeur attendue n’est pas là, il est comptabilisé en perte.' },
      { q: 'Un LBO avec un multiple de revente inférieur au multiple d’achat, à levier élevé…', options: ['Garantit un gain', 'Voit sa perte amplifiée par le levier', 'N’est pas affecté', 'Augmente le TRI'], answer: 1, why: 'Le levier amplifie les écarts : la baisse du multiple pèse très lourd sur les fonds propres.' },
    ],
  },
];