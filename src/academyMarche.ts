/* Cursus « Finance de marché » de l'Académie Meridian.
   Contenu pédagogique original, inspiré des grands thèmes des programmes publics de master en finance de marché.
   Rien ici n'est un conseil d'investissement. Les chiffres historiques sont des ordres de grandeur. */
import type { Module } from './academyData';

export const MARCHE_MODULES: Module[] = [
  /* ============================ TAUX ET OBLIGATIONS ============================ */
  {
    part: 'Finance de marché',
    id: 'obligations',
    title: 'Taux d’intérêt et obligations',
    level: 'Avancé',
    minutes: 55,
    intro: "Le marché obligataire est plus grand que celui des actions, et c'est lui qui fixe le prix de l'argent pour tout le reste. Ce module part de la définition d'une obligation et va jusqu'à la duration, la courbe des taux et le risque de crédit.",
    lessons: [
      {
        id: 'ob-base',
        title: "Qu'est-ce qu'une obligation ?",
        body: [
          "Une **obligation** est un prêt découpé en titres. L'émetteur (un État, une entreprise, une collectivité) emprunte de l'argent aux investisseurs. En échange il promet : de verser un **coupon** (un intérêt, souvent annuel ou semestriel, exprimé en % du nominal) et de rembourser le **nominal** (la valeur faciale, par convention 100 ou 1 000) à une date fixée, la **maturité** ou échéance.",
          "Exemple : une obligation de nominal 100, coupon 4 %, maturité 10 ans, verse 4 par an pendant 10 ans puis 100 la dernière année. Si l'émetteur tient parole, ces flux sont connus à l'avance, d'où le nom de « revenu fixe ». Le risque n'est pas l'incertitude des flux, mais deux choses : que l'émetteur ne paie pas (**risque de crédit**) et que le prix de l'obligation bouge avant l'échéance si les taux changent (**risque de taux**).",
          "Les grandes familles : les **obligations d'État** (Trésor américain « Treasuries », OAT françaises, Bund allemand), considérées comme les moins risquées de leur monnaie ; les **obligations d'entreprises** (investment grade ou high yield selon la qualité) ; les obligations indexées sur l'inflation (TIPS aux États-Unis, OATi en France), dont le nominal suit les prix. Les **zéro-coupon** ne versent rien en cours de route : elles sont émises avec une forte décote et remboursées au nominal.",
          "Une obligation se négocie sur un marché secondaire : son **prix** fluctue chaque jour. Il est coté en pourcentage du nominal. Un prix de 97 signifie 97 % du nominal. Détenir l'obligation jusqu'à l'échéance garantit (si l'émetteur paie) un rendement connu à l'achat ; la revendre avant expose à la variation de prix.",
        ],
        key: ['Obligation = prêt : coupon + nominal à l’échéance', 'Deux risques : crédit (défaut) et taux (variation du prix)', 'Prix coté en % du nominal'],
      },
      {
        id: 'ob-prix',
        title: 'Prix et rendement : la relation inverse',
        body: [
          "Le prix d'une obligation est la **valeur actuelle** de ses flux futurs : chaque coupon et le nominal sont actualisés au taux que le marché exige aujourd'hui pour ce type de risque. P = C/(1+y) + C/(1+y)² + … + (C+N)/(1+y)ⁿ, où y est le rendement exigé. Plus y est élevé, plus les flux lointains valent peu, donc **plus le prix est bas**. Taux et prix évoluent en sens inverse, c'est la règle fondamentale du marché obligataire.",
          "Le **rendement à l'échéance** (yield to maturity, YTM) est le taux y qui égalise le prix de marché à la valeur actuelle des flux. C'est le rendement annuel que l'on obtient si l'on garde jusqu'au bout et que tous les coupons sont réinvestis à ce même taux (hypothèse forte). On distingue aussi le **rendement courant** : coupon / prix, qui ignore le gain ou la perte à l'échéance.",
          "Trois situations : si coupon = rendement, l'obligation cote **au pair** (prix 100) ; si coupon > rendement, elle cote **au-dessus du pair** (une prime) car elle verse plus que ce que le marché exige ; si coupon < rendement, elle cote **en dessous du pair** (une décote). Dans tous les cas, le prix converge vers 100 à l'échéance : c'est le « pull to par ».",
          "Exemple chiffré : une obligation 10 ans à coupon 4 % vaut 100 quand le marché exige 4 %. Si le rendement exigé monte à 6 %, son prix tombe autour de 85 ; s'il descend à 2 %, il monte autour de 118. Même titre, mêmes flux promis : seul le taux d'actualisation a changé. Le simulateur de la leçon suivante te permet de le vérifier.",
        ],
        key: ['Prix = somme des flux actualisés', 'Rendement ↑ ⇒ prix ↓ (et inversement)', 'Au pair / prime / décote selon coupon vs rendement'],
      },
      {
        id: 'ob-duration',
        title: 'Duration et convexité',
        body: [
          "Toutes les obligations ne réagissent pas pareil aux taux. Un titre à 2 ans bouge peu ; un titre à 30 ans bouge énormément. La **duration** mesure cette sensibilité. La **duration de Macaulay** est la durée moyenne pondérée des flux (pondérés par leur valeur actuelle), en années. La **duration modifiée** = Macaulay / (1+y) donne directement la sensibilité : une duration modifiée de 8 signifie qu'une hausse de 1 point (100 pb) du rendement fait baisser le prix d'environ **8 %**.",
          "La duration est plus élevée quand la maturité est longue et quand le coupon est faible (les flux arrivent tard). Une zéro-coupon a une duration égale à sa maturité. C'est pourquoi un ETF d'obligations longues comme TLT (Trésor US 20 ans et plus, duration autour de 16-17 ans) est bien plus volatil qu'un fonds court terme.",
          "La duration est une approximation **linéaire**. La vraie relation prix-rendement est courbe : c'est la **convexité**. Elle est favorable à l'investisseur : pour un même choc, le prix monte plus qu'il ne baisse. Pour un grand mouvement de taux, on corrige : Δprix/prix ≈ −D·Δy + ½·C·(Δy)². Plus la convexité est forte, plus l'estimation par la duration seule se trompe.",
          "En pratique, les gérants utilisent la duration pour **piloter** leur risque de taux : ils la raccourcissent s'ils craignent une hausse des taux, l'allongent s'ils l'attendent en baisse. Ils mesurent aussi la **DV01** (variation de valeur pour 1 pb). Joue avec le simulateur : choisis un choc de +300 pb puis −300 pb et compare l'estimation linéaire au prix exact.",
        ],
        tool: 'bond',
        key: ['Duration modifiée ≈ sensibilité du prix à 1 % de taux', 'Maturité longue / coupon faible ⇒ duration élevée', 'Convexité : la courbe est favorable à l’acheteur'],
      },
      {
        id: 'ob-courbe',
        title: 'La courbe des taux',
        body: [
          "La **courbe des taux** relie le rendement d'obligations d'un même émetteur (ex. Trésor américain) à des maturités différentes : 3 mois, 2 ans, 5 ans, 10 ans, 30 ans. Sa forme dit beaucoup. Normalement elle est **croissante** : prêter plus longtemps est plus risqué (inflation, incertitude), donc le marché exige une **prime de terme**. Une courbe **plate** signale l'indécision ; une courbe **inversée** (taux courts supérieurs aux longs) est atypique.",
          "Trois théories se complètent. Les **anticipations** : le taux long est la moyenne des taux courts attendus ; si le marché prévoit des baisses de taux, la courbe s'aplatit ou s'inverse. La **prime de liquidité / de terme** : les longues paient un supplément pour le risque. La **segmentation** : certains investisseurs (assureurs, fonds de pension) ont des besoins structurels sur des maturités précises et influencent les prix.",
          "Le spread **10 ans − 2 ans** est l'un des indicateurs les plus suivis. Une inversion de la courbe a précédé la plupart des récessions américaines depuis les années 1970, avec un délai qui varie de quelques mois à environ deux ans. Ce n'est pas une loi : en 2022-2023 la courbe s'est fortement inversée, et le calendrier de la récession attendue a été très débattu. Cette régularité reste un signal parmi d'autres, pas une prévision.",
          "La banque centrale contrôle le taux court (taux directeur). Les taux longs sont fixés par le marché, en fonction des anticipations de croissance, d'inflation et de politique monétaire. Quand la banque centrale pratique le **QE** (achat d'obligations), elle pèse aussi sur les taux longs. Distinction essentielle : le **taux réel** = taux nominal − inflation attendue. C'est lui qui compte pour l'économie et pour l'or.",
        ],
        key: ['Courbe normale croissante : prime de terme', 'Inversion (courts > longs) : signal de ralentissement, non certain', 'Taux réel = nominal − inflation attendue'],
      },
      {
        id: 'ob-credit',
        title: 'Risque de crédit et spreads',
        body: [
          "Une entreprise qui emprunte doit payer plus cher qu'un État de la même monnaie : la différence est le **spread de crédit**. Il rémunère le risque de défaut, la moindre liquidité et l'incertitude. Spread = rendement de l'obligation d'entreprise − rendement de l'État de même maturité. Un spread de 150 pb (1,5 %) signifie que le marché demande 1,5 point de plus que le Trésor.",
          "Les agences de notation (S&P, Moody's, Fitch) classent les émetteurs. De **AAA** (meilleure) à **BBB-** : **investment grade**. En dessous (**BB+** et moins) : **high yield**, ou « junk bonds », qui paient davantage mais font plus souvent défaut. Une dégradation fait chuter le prix (le spread s'élargit) ; la perte du statut investment grade (« fallen angel ») oblige certains fonds à vendre, ce qui amplifie la baisse.",
          "La perte espérée sur une obligation se résume ainsi : **perte espérée ≈ probabilité de défaut × (1 − taux de récupération)**. Si la probabilité de défaut à 1 an est de 2 % et que l'on récupère 40 % du nominal, la perte espérée est de 2 % × 60 % = 1,2 % par an. Le spread observé est en général supérieur à cette perte espérée, car l'investisseur demande aussi une compensation pour le risque et l'illiquidité.",
          "Les spreads sont un thermomètre de la peur. Ils s'élargissent brutalement en crise (2008 : les spreads high yield ont dépassé 20 points de pourcentage, mars 2020 : fortement élargis en quelques semaines) et se resserrent en période d'euphorie. Observer l'écart de comportement entre un ETF d'obligations d'État (TLT) et un ETF high yield (HYG) donne en un coup d'œil le climat de crédit.",
        ],
        key: ['Spread = rendement entreprise − rendement État', 'Investment grade (≥ BBB-) vs high yield', 'Perte espérée ≈ proba de défaut × (1 − récupération)'],
      },
      {
        id: 'ob-2022',
        title: 'Cas : 2022, la pire année des obligations',
        body: [
          "Pendant quarante ans (du début des années 1980 à 2020), les taux ont globalement baissé, ce qui a poussé les prix obligataires à la hausse. Les obligations passaient pour « sûres » et pour un amortisseur naturel des actions. Fin 2021, le rendement du Treasury 10 ans était d'environ 1,5 %, et celui des taux courts proche de zéro.",
          "En 2022, l'inflation américaine atteint des niveaux inconnus depuis les années 1980. La Fed relève son taux directeur de près de 0 % à plus de 4 % en un an, l'un des cycles de resserrement les plus rapides de l'histoire récente. Le rendement 10 ans monte à environ 3,9 % fin 2022. Avec une duration élevée, les obligations longues s'effondrent : l'ETF TLT perd environ 30 % sur l'année, et l'indice obligataire américain global recule d'environ 13 %, sa pire année depuis très longtemps.",
          "Résultat inattendu : actions **et** obligations ont baissé en même temps. Le portefeuille classique 60 % actions / 40 % obligations a connu l'une de ses pires années, car la corrélation actions-obligations, négative pendant des décennies, est devenue positive : la cause commune (l'inflation et la hausse des taux) a frappé les deux classes d'actifs. La diversification n'est pas garantie, elle dépend du régime économique.",
          "Le graphique ci-dessous compare TLT (obligations longues) et SPY (actions) sur 2022 (données réelles chargées depuis le site). Remarque la chronologie : la baisse des deux actifs suit les annonces de la Fed. Leçon : le « risque de taux » n'est pas théorique, et la duration est précisément la mesure qui annonçait l'ampleur de la perte.",
        ],
        study: {
          title: '2022 : obligations longues (TLT) et actions (SPY), base 100',
          from: '2021-12-31',
          to: '2022-12-31',
          series: [
            { label: 'TLT (Trésor US long terme)', color: '#5aa9ff', symbol: 'TLT' },
            { label: 'SPY (actions US)', color: '#f5a524', symbol: 'SPY' },
          ],
          read: [
            "La baisse de TLT est plus forte que celle de SPY : la duration longue a amplifié le choc de taux.",
            "Les deux courbes baissent ensemble : pas de protection par la diversification actions/obligations cette année-là.",
            "Si tu connais la duration de TLT (~16), tu peux estimer la perte : environ 16 × la hausse du taux long (≈ 2 points) ≈ 32 %, avant l'effet de la convexité et les coupons encaissés. L'ordre de grandeur colle.",
          ],
        },
        key: ['Duration longue + hausse rapide des taux = lourdes pertes', 'Corrélation actions/obligations non stable', 'Un portefeuille 60/40 n’est pas à l’abri'],
      },
    ],
    quiz: [
      { q: 'Si le rendement exigé par le marché monte, le prix d’une obligation existante…', options: ['Monte', 'Baisse', 'Reste identique', 'Dépend uniquement du coupon'], answer: 1, why: 'Les flux fixes sont actualisés à un taux plus élevé : leur valeur actuelle diminue.' },
      { q: 'Une obligation à coupon 4 % cote 100 quand le rendement exigé est de…', options: ['2 %', '4 %', '6 %', '8 %'], answer: 1, why: 'Quand coupon = rendement exigé, le prix est au pair.' },
      { q: 'Une duration modifiée de 8 signifie qu’une hausse de 1 point des taux fait baisser le prix d’environ…', options: ['0,8 %', '4 %', '8 %', '80 %'], answer: 2, why: 'Δprix/prix ≈ −duration modifiée × Δrendement : 8 × 1 % = 8 %.' },
      { q: 'Quelle obligation est la plus sensible aux taux, toutes choses égales par ailleurs ?', options: ['Maturité 2 ans, coupon élevé', 'Maturité 30 ans, coupon faible', 'Maturité 5 ans, coupon moyen', 'Un dépôt à vue'], answer: 1, why: 'Maturité longue et coupon faible augmentent la duration.' },
      { q: 'La convexité, pour un investisseur acheteur d’obligations, est…', options: ['Un coût caché', 'Favorable : le prix monte plus qu’il ne baisse pour un choc égal', 'Sans effet', 'Une taxe'], answer: 1, why: 'La courbe prix-rendement est convexe : gains amplifiés, pertes atténuées par rapport à l’approximation linéaire.' },
      { q: 'Une courbe des taux inversée signifie que…', options: ['Les taux courts sont supérieurs aux taux longs', 'Les taux longs sont très élevés', 'La banque centrale baisse ses taux', 'Il n’y a plus d’inflation'], answer: 0, why: 'Inversion : taux courts > taux longs. C’est un signal de ralentissement historique, pas une certitude.' },
      { q: 'Pourquoi les actions et les obligations ont-elles chuté ensemble en 2022 ?', options: ['Hasard pur', 'Un facteur commun (inflation, hausse rapide des taux) a pesé sur les deux', 'Une faillite d’État', 'Une erreur de cotation'], answer: 1, why: 'Hausse des taux : baisse des obligations par la duration, et baisse des actions par l’actualisation et le ralentissement attendu.' },
    ],
  },

  /* ============================ OPTIONS ============================ */
  {
    part: 'Finance de marché',
    id: 'options',
    title: 'Options : fonctionnement, valorisation et grecques',
    level: 'Avancé',
    minutes: 65,
    intro: "Une option est un droit, pas une obligation. Ce droit a un prix, et ce prix obéit à des lois précises. Tu vas comprendre d'où vient la prime, ce que signifient delta, gamma, thêta et vega, et comment les professionnels construisent des positions avec.",
    lessons: [
      {
        id: 'op-base',
        title: 'Rappels : call, put, moneyness',
        body: [
          "Un **call** donne le droit (pas l'obligation) d'**acheter** un actif à un prix fixé, le **strike** K, jusqu'à (ou à) une date, l'**échéance**. Un **put** donne le droit de **vendre**. L'acheteur paie une **prime** au vendeur, qui s'engage à honorer le droit. Sur les actions américaines, un contrat porte sur **100 actions** : une prime cotée 2,50 $ représente donc 250 $ par contrat.",
          "Les options **européennes** ne s'exercent qu'à l'échéance ; les **américaines** à tout moment (cas des options sur actions américaines). On parle de **moneyness** : un call est **dans la monnaie** (ITM) si le cours dépasse le strike, **à la monnaie** (ATM) s'il en est proche, **hors de la monnaie** (OTM) s'il est inférieur. Pour un put, c'est l'inverse.",
          "La prime se décompose en **valeur intrinsèque** (ce que l'option vaudrait si on l'exerçait maintenant : max(S − K, 0) pour un call) et **valeur temps** (le supplément payé pour la possibilité que ça tourne en sa faveur d'ici l'échéance). Une option OTM n'a que de la valeur temps, qui s'évapore jusqu'à zéro à l'échéance.",
          "Pourquoi utiliser des options ? Pour **spéculer avec un levier** (une petite prime contrôle 100 actions), pour **se couvrir** (un put protège un portefeuille, comme une assurance), ou pour **générer un revenu** (vendre des options contre une prime). Le prix de cet effet de levier : une option perd souvent **100 % de sa prime**, et un vendeur d'option à nu peut perdre bien plus que la prime reçue.",
        ],
        key: ['Call = droit d’acheter, put = droit de vendre', 'Prime = valeur intrinsèque + valeur temps', '1 contrat = 100 actions (options US)'],
      },
      {
        id: 'op-facteurs',
        title: 'Ce qui fait le prix d’une option',
        body: [
          "Cinq facteurs déterminent la prime : le **cours** de l'actif (S), le **strike** (K), le **temps** restant (T), la **volatilité** attendue (σ) et le **taux sans risque** (r). On y ajoute les dividendes attendus. Pour un call : S ↑ ⇒ prime ↑ ; K ↑ ⇒ prime ↓ ; T ↑ ⇒ prime ↑ ; σ ↑ ⇒ prime ↑ ; r ↑ ⇒ prime légèrement ↑. Pour un put, le signe est inverse pour S et K.",
          "Le facteur le moins intuitif est la **volatilité** : plus l'actif peut beaucoup bouger, plus l'option a de chances de finir très dans la monnaie, alors que sa perte reste limitée à la prime. L'option est une **assurance asymétrique** : on profite du haut, on est protégé du bas. Donc la volatilité attendue fait monter la prime, que l'on soit sur un call ou sur un put.",
          "La **parité call-put** relie les deux : C − P = S − K·e^(−rT) (options européennes, sans dividende). Si cette égalité est violée, il existe un **arbitrage** (un gain sans risque) que les professionnels exploitent immédiatement, ce qui la maintient en pratique. Elle sert aussi à retrouver le prix d'un put quand on connaît celui du call.",
          "Une option achetée **perd de la valeur chaque jour** même si rien ne bouge : c'est la dégradation du temps (le thêta). C'est ce qui fait que beaucoup de débutants perdent en achetant des options OTM à courte échéance : il faut non seulement avoir raison sur la direction, mais aussi sur le **moment** et l'**ampleur** du mouvement.",
        ],
        key: ['5 facteurs : S, K, T, σ, r', 'Plus de volatilité ⇒ prime plus chère (call et put)', 'Parité call-put : C − P = S − K·e^(−rT)'],
      },
      {
        id: 'op-bs',
        title: 'Black-Scholes : l’idée et ses limites',
        body: [
          "En 1973, Black, Scholes et Merton publient une formule de prix pour les options européennes (Scholes et Merton recevront le prix Nobel d'économie en 1997). L'idée géniale : on peut **répliquer** l'option avec une position dynamique en action et en cash. Si l'on sait fabriquer l'option à partir de ces deux actifs, son prix est le coût de cette fabrication. La probabilité réelle de hausse ne compte pas : seule la volatilité compte.",
          "Pour un call : C = S·N(d₁) − K·e^(−rT)·N(d₂), avec d₁ = [ln(S/K) + (r + σ²/2)·T] / (σ√T) et d₂ = d₁ − σ√T, où N est la fonction de répartition de la loi normale. Pas besoin de retenir la formule : retiens que N(d₂) est (en monde « neutre au risque ») la probabilité que l'option finisse dans la monnaie, et que N(d₁) est le delta.",
          "Les hypothèses : cours suivant un mouvement brownien géométrique (rendements log-normaux), **volatilité constante**, taux constant, pas de coûts de transaction, trading continu, pas de dividendes. Aucune n'est vraie. Le krach de 1987 (−20 % en un jour) était un événement de probabilité quasi nulle dans ce modèle. Les marchés réels ont des **queues épaisses** (les gros mouvements sont plus fréquents) et la volatilité change dans le temps.",
          "Black-Scholes reste le **langage commun** : les traders ne l'utilisent pas pour trouver le « vrai prix », mais pour traduire un prix en volatilité implicite. Essaie le simulateur : change la volatilité, la durée, le strike, et regarde comment bougent le prix et les grecques. Attention : c'est un modèle d'enseignement, sans dividendes ni exercice anticipé.",
        ],
        tool: 'option',
        key: ['Prix = coût de la réplication dynamique', 'N(d₁) = delta, N(d₂) ≈ proba ITM (monde neutre au risque)', 'Hypothèses fausses mais langage commun du marché'],
      },
      {
        id: 'op-grecques',
        title: 'Les grecques en pratique',
        body: [
          "Les **grecques** mesurent la sensibilité de la prime à chaque facteur. Le **delta** (Δ) : de combien la prime varie pour 1 $ de mouvement du sous-jacent. Un call de delta 0,60 gagne environ 0,60 $ si l'action monte de 1 $. Entre 0 et 1 pour un call, entre −1 et 0 pour un put. On l'interprète aussi, très approximativement, comme la probabilité que l'option finisse dans la monnaie, et comme le **ratio de couverture** : un contrat (100 actions) de delta 0,6 se couvre en vendant 60 actions.",
          "Le **gamma** (Γ) : de combien le delta varie quand le cours bouge. Il est maximal pour une option à la monnaie proche de l'échéance. Un gamma élevé signifie que la position gagne vite si le cours part dans le bon sens (convexité favorable pour l'acheteur) et que le vendeur doit rééquilibrer sa couverture sans cesse (risque pour le vendeur).",
          "Le **thêta** (Θ) : la perte de valeur par jour qui passe. Il est négatif pour l'acheteur, positif pour le vendeur ; c'est le « loyer » payé pour détenir la convexité. Le **vega** : de combien la prime varie pour 1 point de volatilité implicite en plus. Un acheteur d'option est « long vega » : il gagne si la peur du marché augmente. Le **rho** : la sensibilité au taux, faible sauf pour les très longues échéances.",
          "Un résumé utile : **gamma et thêta vont toujours ensemble, en sens opposés**. Ce que l'on gagne en convexité (gamma), on le paie en temps (thêta). Un trader qui achète des options parie que le mouvement réel sera plus grand que celui que le prix implicite suppose. Un vendeur parie le contraire. Le simulateur te permet de voir comment le thêta s'accélère à l'approche de l'échéance.",
        ],
        key: ['Delta = sensibilité au cours et ratio de couverture', 'Gamma et thêta : se paient l’un l’autre', 'Vega : sensibilité à la volatilité implicite'],
      },
      {
        id: 'op-vol',
        title: 'Volatilité implicite, smile et VIX',
        body: [
          "On observe le **prix** de marché d'une option. En inversant la formule de Black-Scholes, on en déduit la volatilité qui justifie ce prix : la **volatilité implicite**. C'est le prix de l'option exprimé en « unités de peur ». Elle se compare à la **volatilité réalisée** (celle qui s'est effectivement produite). En moyenne, l'implicite est supérieure à la réalisée : c'est la **prime de risque de volatilité**, que touchent les vendeurs d'options… jusqu'au jour d'une crise.",
          "Si Black-Scholes était vrai, toutes les options d'un même sous-jacent auraient la même volatilité implicite, quel que soit le strike. En réalité, on observe un **smile** ou plutôt un **skew** pour les indices actions : les puts très OTM (protection contre le krach) ont une implicite plus élevée. Les investisseurs paient plus cher l'assurance contre les chutes, et cette demande structurelle crée l'asymétrie. Le skew est apparu après le krach de 1987.",
          "Le **VIX**, souvent appelé « indice de la peur », mesure la volatilité implicite à 30 jours de l'indice S&P 500, calculée à partir d'un grand nombre d'options sur l'indice. Il est exprimé en points de volatilité annualisée : un VIX de 20 implique un mouvement attendu d'environ 20 %/√12 ≈ 5,8 % sur un mois, ou environ 1,25 % par jour. Il a dépassé 80 lors de la crise de 2008 et en mars 2020. Un niveau de 12-15 traduit le calme, 25-30 la tension.",
          "Le VIX est **négativement corrélé** avec les actions : il monte quand elles chutent. D'où l'intérêt de produits qui répliquent la volatilité. Attention : les ETN/ETF courts terme sur le VIX perdent structurellement de la valeur (le **contango** des futures VIX) ; en février 2018, un produit à effet de levier inverse (XIV) a perdu l'essentiel de sa valeur en une soirée et a été clôturé. Une leçon sur les produits complexes.",
        ],
        key: ['Implicite = volatilité déduite du prix de marché', 'Skew : les puts OTM sont plus chers (assurance krach)', 'VIX : volatilité implicite 30 jours du S&P 500'],
      },
      {
        id: 'op-strat',
        title: 'Stratégies classiques et risques',
        body: [
          "Une option seule a un profil simple (voir le simulateur de gain/perte de l'onglet précédent). Combinées, elles dessinent des profils sur mesure. La **protective put** (acheter l'action + un put) : une assurance, la perte est limitée à la prime et à l'écart au strike. Le **covered call** (détenir l'action + vendre un call OTM) : on encaisse une prime en échange de plafonner le gain ; utile en marché stable, coûteux si l'action s'envole.",
          "Le **collar** associe les deux : action + put acheté + call vendu. La prime du call finance (en partie ou en totalité) l'achat du put. On borne le résultat dans un couloir. Les **spreads verticaux** : un bull call spread (acheter un call de strike K₁, vendre un call de strike K₂ > K₁) coûte moins cher qu'un call seul, avec un gain et une perte maximum connus. Idem pour les put spreads.",
          "Les stratégies de **volatilité** : le **straddle** (acheter un call et un put au même strike) gagne si le mouvement est grand dans un sens ou dans l'autre ; il perd si le titre reste stable (par exemple autour d'une publication de résultats, où le marché a déjà intégré un gros mouvement dans les primes). Vendre un straddle est la position inverse : gain limité, perte potentiellement très élevée.",
          "Les risques à connaître avant de toucher aux options : (1) la **perte totale de la prime** est fréquente ; (2) la **vente à nu** (call vendu sans détenir l'action) a une perte théoriquement illimitée ; (3) l'**assignation** : le vendeur d'une option américaine peut être exercé avant l'échéance ; (4) la **liquidité** : les écarts achat/vente (spreads) sont larges sur les options peu échangées ; (5) les **événements** (résultats, annonces) font bouger la volatilité implicite et peuvent faire perdre de l'argent même si la direction était bonne (« vol crush »). Dans Meridian, le site reste pédagogique : l'objectif est de comprendre, pas d'inciter à spéculer.",
        ],
        tool: 'payoff',
        key: ['Protective put = assurance ; covered call = revenu contre plafond', 'Straddle : parie sur l’ampleur, pas la direction', 'Vente à nu : perte potentiellement illimitée'],
      },
    ],
    quiz: [
      { q: 'La valeur temps d’une option OTM à l’échéance vaut…', options: ['Sa prime initiale', '0', 'Le strike', 'La volatilité'], answer: 1, why: 'À l’échéance, il ne reste que la valeur intrinsèque. Une option OTM vaut zéro.' },
      { q: 'Quand la volatilité implicite augmente, la prime d’un call comme d’un put…', options: ['Baisse', 'Monte', 'Reste identique', 'Dépend du strike uniquement'], answer: 1, why: 'Plus de volatilité = plus de chances de gros mouvements, pour une perte limitée à la prime.' },
      { q: 'Un call de delta 0,5 sur 100 actions se couvre en…', options: ['Vendant 50 actions', 'Achetant 50 actions', 'Vendant 100 actions', 'Achetant 100 actions'], answer: 0, why: 'Le call gagne 0,5 par $ de hausse par action, soit 50 $ pour 100 actions : on vend 50 actions pour être neutre.' },
      { q: 'Quel couple de grecques va toujours en sens opposé pour un acheteur d’option ?', options: ['Delta et rho', 'Gamma et thêta', 'Vega et rho', 'Delta et vega'], answer: 1, why: 'Le gamma (convexité gagnée) se paie par le thêta (perte de valeur temporelle).' },
      { q: 'Qu’est-ce que le VIX mesure ?', options: ['Le volume du S&P 500', 'La volatilité implicite à 30 jours du S&P 500', 'Le nombre d’options en circulation', 'Les taux courts'], answer: 1, why: 'Il est calculé à partir des prix d’options sur le S&P 500 et reflète la volatilité attendue sur 30 jours.' },
      { q: 'Le covered call…', options: ['Protège totalement contre la baisse', 'Plafonne le gain en échange d’une prime encaissée', 'Est une vente à nu', 'Multiplie le levier'], answer: 1, why: 'On détient l’action (pas de risque de vente à nu) et on vend un call : prime encaissée mais gain plafonné.' },
      { q: 'Pourquoi Black-Scholes est-il quand même utilisé ?', options: ['Parce que ses hypothèses sont exactes', 'Comme langage commun pour exprimer un prix en volatilité implicite', 'Parce qu’il prédit la direction du cours', 'Il est obligatoire par la loi'], answer: 1, why: 'Le modèle est imparfait, mais il permet de comparer des options entre elles grâce à la volatilité implicite.' },
    ],
  },

  /* ============================ FUTURES, SWAPS, COUVERTURE ============================ */
  {
    part: 'Finance de marché',
    id: 'futures',
    title: 'Futures, swaps et couverture',
    level: 'Avancé',
    minutes: 50,
    intro: "Les contrats à terme et les swaps sont les outils des entreprises et des institutions pour transférer un risque. Tu verras comment ils sont valorisés, pourquoi le levier est un couteau à double tranchant, et comment on construit une couverture.",
    lessons: [
      {
        id: 'fu-base',
        title: 'Forward et futures',
        body: [
          "Un **contrat à terme** (forward) est un accord pour acheter ou vendre un actif à un **prix fixé aujourd'hui**, livré à une date future. Il est conclu de gré à gré entre deux parties et porte donc un **risque de contrepartie** : si l'une ne paie pas, l'autre est exposée. Un **future** est la version **standardisée** et négociée en bourse (CME, ICE, Eurex) : taille, échéance et qualité de l'actif sont fixées, et une **chambre de compensation** s'interpose entre acheteurs et vendeurs, ce qui supprime le risque de contrepartie.",
          "Le mécanisme clé est la **marge**. À l'ouverture, chaque partie dépose un **dépôt de garantie** (marge initiale), une petite fraction de la valeur du contrat. Chaque soir, les positions sont **réévaluées au prix du marché** (mark-to-market) : les pertes sont prélevées, les gains crédités. Si le compte tombe sous un seuil (marge de maintenance), c'est l'**appel de marge** : il faut recharger le compte, sinon la position est fermée de force.",
          "À qui servent-ils ? Aux **couvreurs** (hedgers) : une compagnie aérienne fixe le prix de son carburant, un agriculteur celui de sa récolte, un exportateur le taux de change. Aux **spéculateurs**, qui prennent le risque que les premiers veulent éviter, et fournissent ainsi de la liquidité. Aux **arbitragistes**, qui font respecter la cohérence entre prix au comptant et prix à terme.",
          "Les futures existent sur les indices (E-mini S&P 500, multiplicateur 50 $ par point), les matières premières (pétrole, or, blé), les taux (Treasuries), les devises. Ils sont à **règlement en espèces** ou à **livraison physique**. La plupart des positions sont débouclées avant l'échéance par une opération inverse.",
        ],
        key: ['Future = contrat standardisé, compensé, appel de marge quotidien', 'Hedgers transfèrent le risque, spéculateurs le prennent', 'Marge initiale = fraction de la valeur : effet de levier'],
      },
      {
        id: 'fu-prix',
        title: 'Prix théorique : coût de portage, contango, backwardation',
        body: [
          "Le prix à terme d'un actif qui ne verse rien se déduit par **arbitrage**, sans prévision. Si on peut acheter l'actif aujourd'hui au prix S, emprunter l'argent au taux r et le garder jusqu'à T, alors le prix à terme équitable est **F = S·e^(rT)**. Si F était plus haut, on achèterait au comptant, vendrait à terme et empocherait la différence sans risque ; s'il était plus bas, l'inverse. Pour un indice qui verse un dividende q : **F = S·e^((r − q)T)**.",
          "Pour les matières premières, on ajoute les **coûts de stockage** et on retire le **rendement de convenance** (le bénéfice de détenir physiquement le produit : ne pas manquer de pétrole). Ainsi F = S·e^((r + stockage − convenance)·T). Quand F > S, la courbe est en **contango** (les échéances lointaines sont plus chères) ; quand F < S, elle est en **backwardation** (le spot est plus cher : pénurie immédiate).",
          "À l'approche de l'échéance, le prix du future **converge** vers le prix au comptant : la différence F − S, la **base**, tend vers zéro. C'est pourquoi les ETF qui détiennent des futures (pétrole, VIX) subissent le **roll** : chaque mois, ils vendent le contrat proche et achètent le suivant. En contango, ils rachètent plus cher que ce qu'ils vendent : une perte structurelle, même si le spot ne bouge pas. C'est la raison pour laquelle un ETF pétrole peut perdre sur un an alors que le pétrole est stable.",
          "Exemple chiffré : S&P 500 à 5 000, taux 4 %, dividendes 1,5 %, échéance 3 mois. F = 5 000 × e^((0,04 − 0,015) × 0,25) ≈ 5 031. Le future est un peu plus cher que l'indice, car l'argent immobilisé rapporterait plus que les dividendes perdus. Le prix à terme n'est **pas une prévision** du cours futur : c'est le coût de financer la position jusqu'à l'échéance.",
        ],
        key: ['F = S·e^(rT) par arbitrage (coût de portage)', 'Contango F > S ; backwardation F < S', 'Roll en contango : perte structurelle des ETF à futures'],
      },
      {
        id: 'fu-levier',
        title: 'Levier, marge et catastrophes',
        body: [
          "Un future ne demande qu'une fraction de la valeur en dépôt, donc le **levier** est intégré. Un contrat E-mini S&P 500 avec l'indice à 5 000 représente 5 000 × 50 = **250 000 $** de valeur notionnelle. Si le dépôt initial est de l'ordre de 12 000 $ (il varie selon les périodes et les courtiers), une baisse de 4 % de l'indice (−10 000 $) consomme l'essentiel du dépôt. Les gains et pertes se calculent sur 250 000 $, pas sur 12 000 $.",
          "C'est là que naissent les accidents : on ne perd pas seulement la mise. Le 20 avril 2020, le contrat pétrole WTI (échéance mai) a clôturé à **−37,63 $** le baril : un prix négatif, du jamais vu. Les stockages étaient pleins, les détenteurs de contrats sur le point d'être livrés physiquement n'avaient nulle part où mettre le pétrole et ont payé pour s'en défaire. Les investisseurs particuliers longs sur certains ETF pétrole ont subi de lourdes pertes.",
          "Autre cas célèbre : la faillite de **Barings** en 1995, causée par un trader à Singapour qui cachait ses pertes sur des futures Nikkei ; la banque, vieille de plus de deux siècles, s'est effondrée. Ou **Metallgesellschaft** (1993), dont la stratégie de couverture sur le pétrole a généré des appels de marge si importants qu'elle a manqué de liquidités, alors même que la position économique n'était pas nécessairement perdante.",
          "Règles de survie : calculer la **valeur notionnelle**, pas seulement le dépôt ; fixer sa perte maximale **avant** d'ouvrir ; garder du **cash** pour faire face aux appels de marge ; ne jamais confondre un gain de levier avec une compétence. Dans Meridian, aucun produit à levier n'est proposé : c'est volontaire.",
        ],
        key: ['Notionnel = prix × multiplicateur : toujours le calculer', 'Appel de marge : liquidité plus importante que la thèse', 'Pétrole négatif (20/04/2020), Barings (1995)'],
      },
      {
        id: 'fu-swaps',
        title: 'Swaps de taux et CDS',
        body: [
          "Un **swap de taux** échange des flux d'intérêts sur un nominal notionnel (qui n'est jamais échangé) : une partie paie un taux **fixe**, l'autre un taux **variable** (aujourd'hui lié à SOFR en dollars, ESTR en euros, qui ont remplacé le LIBOR). Exemple : une entreprise a emprunté à taux variable et craint la hausse des taux ; elle conclut un swap où elle **paie le fixe et reçoit le variable**. Le variable reçu compense le variable payé sur sa dette : elle est devenue, de fait, à taux fixe.",
          "Un swap n'est pas un pari, c'est un **transformateur de risque**. Le **taux fixe du swap** est fixé de façon à ce que sa valeur initiale soit nulle, il se déduit de la courbe des taux (c'est le taux qui égalise les valeurs actuelles des deux jambes). Ensuite, sa valeur évolue avec les taux : celui qui paie le fixe gagne quand les taux montent. Le marché des swaps de taux est l'un des plus grands du monde par encours notionnel.",
          "Un **CDS** (credit default swap) est une assurance contre le défaut d'une entreprise ou d'un État. L'acheteur de protection paie une prime périodique (le spread CDS) ; en cas de défaut, le vendeur compense la perte. Le spread CDS est un indicateur du risque de crédit en temps réel : il augmente avant les dégradations. En 2008, **AIG** avait vendu des CDS en quantités énormes sans les provisions nécessaires, et a dû être sauvée par l'État américain.",
          "Les swaps et CDS se négocient de gré à gré, mais depuis la crise de 2008 (réglementations Dodd-Frank, EMIR), la plupart des contrats standard sont **compensés centralement**, avec dépôts de garantie, pour réduire le risque systémique. Si tu retiens une chose : les dérivés ne créent pas le risque, ils le déplacent, de ceux qui ne veulent pas le porter vers ceux qui acceptent de le prendre.",
        ],
        key: ['Swap : on échange fixe contre variable, pas le nominal', 'Taux fixe du swap : valeur initiale nulle', 'CDS : assurance contre le défaut, spread = thermomètre du crédit'],
      },
      {
        id: 'fu-couv',
        title: 'Construire une couverture',
        body: [
          "Couvrir, c'est prendre une position qui **compense** une exposition existante. Un gérant détient 1 000 000 $ d'actions américaines et craint une baisse à court terme mais ne veut pas vendre (fiscalité, coûts). Il peut **vendre des futures** sur l'indice. Si le marché baisse, la perte sur les actions est compensée par le gain sur les futures. Il n'élimine pas le risque : il l'a transformé (moins de risque de marché, mais il renonce aussi aux gains pendant la couverture).",
          "Le nombre de contrats se calcule avec le **bêta** du portefeuille : N = β × V / (F × multiplicateur). Exemple : portefeuille de 1 000 000 $ avec un bêta de 1,2 ; future E-mini à 5 000 (valeur 250 000 $) : N = 1,2 × 1 000 000 / 250 000 = **4,8**, soit environ 5 contrats à vendre. Le bêta mesure de combien le portefeuille bouge quand le marché bouge de 1 % : un bêta de 1,2 signifie 1,2 % en moyenne.",
          "Aucune couverture n'est parfaite. Le **risque de base** : le prix du future ne suit pas exactement l'actif couvert (différence de composition, de maturité). Le **coût** : frais, roll des contrats, prime d'une option si on couvre avec des puts. L'**erreur de bêta** : le bêta est estimé sur le passé et varie. Et le **risque de liquidité** : des appels de marge sur la couverture peuvent arriver avant que la perte sur les actions ne soit réalisée.",
          "Autres exemples de couverture : l'importateur européen qui achète en dollars vend des dollars à terme ; la compagnie aérienne qui achète du kérosène à terme ; la banque qui échange un prêt à taux fixe contre du variable via un swap. Dans tous les cas, la question à se poser est la même : **quel risque je veux garder, quel risque je veux transférer, et à quel coût ?**",
        ],
        key: ['N contrats = β × valeur du portefeuille / valeur d’un contrat', 'Couvrir transforme le risque, ne l’annule pas', 'Risque de base, coût, erreur de bêta'],
      },
    ],
    quiz: [
      { q: 'Qu’est-ce qui distingue un future d’un forward ?', options: ['Le future est standardisé, coté et compensé', 'Le future n’a pas d’échéance', 'Le forward est toujours à règlement en espèces', 'Il n’y a aucune différence'], answer: 0, why: 'Le future est standardisé et passe par une chambre de compensation, d’où l’appel de marge quotidien.' },
      { q: 'Un contrat future E-mini S&P 500 (multiplicateur 50 $) avec l’indice à 4 000 a une valeur notionnelle de…', options: ['4 000 $', '50 000 $', '200 000 $', '2 000 000 $'], answer: 2, why: '4 000 points × 50 $ = 200 000 $.' },
      { q: 'En contango, la courbe des futures est…', options: ['Au-dessus du prix au comptant, échéances lointaines plus chères', 'En dessous du prix au comptant', 'Plate par définition', 'Sans lien avec le coût de portage'], answer: 0, why: 'Contango : F > S, ce qui pénalise les ETF qui doivent rouler leurs contrats.' },
      { q: 'Une entreprise endettée à taux variable craint une hausse des taux. Elle peut…', options: ['Payer le fixe et recevoir le variable via un swap', 'Recevoir le fixe et payer le variable', 'Acheter un CDS', 'Vendre un future sur l’or'], answer: 0, why: 'Le variable reçu compense le variable payé sur sa dette : elle se retrouve à taux fixe.' },
      { q: 'Portefeuille de 500 000 $, bêta 1, future valant 250 000 $. Combien de contrats vendre pour une couverture totale ?', options: ['1', '2', '4', '0,5'], answer: 1, why: 'N = β × V / valeur d’un contrat = 1 × 500 000 / 250 000 = 2.' },
      { q: 'Que s’est-il passé le 20 avril 2020 sur le pétrole WTI ?', options: ['Le contrat mai a clôturé à un prix négatif', 'L’OPEP a doublé sa production', 'Les marchés ont fermé', 'Le prix a atteint 100 $'], answer: 0, why: 'Les stockages saturés ont poussé le contrat à clôturer à environ −37 $.' },
    ],
  },

  /* ============================ PORTEFEUILLE ============================ */
  {
    part: 'Finance de marché',
    id: 'portefeuille-theorie',
    title: 'Théorie du portefeuille et gestion du risque',
    level: 'Avancé',
    minutes: 70,
    intro: "Comment combiner des actifs pour obtenir le meilleur rapport rendement/risque ? De Markowitz au CAPM, des facteurs de Fama-French à la VaR : ce module donne le socle théorique de la gestion d'actifs, avec des outils pour tester chaque idée.",
    lessons: [
      {
        id: 'pt-rr',
        title: 'Rendement et risque : bien les mesurer',
        body: [
          "Le **rendement simple** sur une période : (P₁ − P₀ + dividendes) / P₀. Le **rendement logarithmique** : ln(P₁/P₀). Les rendements logarithmiques s'additionnent dans le temps (pratique en modélisation), les rendements simples s'agrègent entre actifs. Pour de petites variations, ils sont quasiment identiques.",
          "Le **risque** est le plus souvent mesuré par l'**écart-type** des rendements (la volatilité). On l'annualise : volatilité quotidienne × √252 (environ 252 jours de bourse). Une action qui varie de 1,5 % par jour a une volatilité annuelle d'environ 24 %. Attention : l'écart-type traite hausses et baisses de la même façon, alors que l'investisseur ne s'inquiète que des baisses.",
          "D'où d'autres mesures : le **drawdown** (perte depuis le dernier sommet : −30 % signifie que l'on est 30 % sous son plus haut), le **drawdown maximal** (pire baisse historique), la **semi-variance** (volatilité des seuls rendements négatifs), et la **durée de récupération**. Rappel : après −50 %, il faut +100 % pour revenir, ce que l'outil « Récupération » de l'Académie illustre.",
          "Le **rendement moyen arithmétique** est trompeur sur plusieurs années : un actif qui fait +50 % puis −50 % a un rendement moyen de 0 %, mais perd 25 % en réalité (1,5 × 0,5 = 0,75). Le bon indicateur pour un investisseur qui laisse faire est le **rendement géométrique** (annualisé, CAGR). Plus la volatilité est élevée, plus l'écart entre les deux est grand (≈ σ²/2) : la volatilité **coûte** du rendement composé.",
        ],
        key: ['Volatilité annuelle = vol. quotidienne × √252', 'Drawdown : la douleur que l’investisseur ressent vraiment', 'Géométrique < arithmétique : la volatilité coûte'],
      },
      {
        id: 'pt-div',
        title: 'Diversification et frontière efficiente',
        body: [
          "En 1952, **Harry Markowitz** (prix Nobel 1990) formalise une idée de bon sens : ne pas mettre tous ses œufs dans le même panier, mais en la rendant mesurable. Le risque d'un portefeuille ne dépend pas seulement du risque de chaque actif, mais de la façon dont ils **bougent ensemble**, la **corrélation** ρ. Pour deux actifs : σ² = w₁²σ₁² + w₂²σ₂² + 2·w₁·w₂·ρ·σ₁σ₂.",
          "Si ρ = 1, il n'y a aucun gain : le risque est la moyenne pondérée. Si ρ < 1, le risque du mélange est **inférieur** à la moyenne des risques : c'est le seul « repas gratuit » de la finance. Avec ρ = −1, on pourrait annuler totalement le risque. Avec plusieurs dizaines d'actions, le risque **spécifique** à chaque entreprise disparaît presque, mais le **risque de marché** (systématique) reste : on ne peut pas le diversifier.",
          "Pour tout ensemble d'actifs, on peut tracer la **frontière efficiente** : la courbe des portefeuilles qui offrent le **rendement maximal pour un risque donné**. Les portefeuilles sous la frontière sont inefficaces (on peut avoir mieux). Le point de variance minimale est le portefeuille le moins risqué ; le **portefeuille tangent** est celui qui maximise le ratio de Sharpe. Essaie le simulateur : fais varier la corrélation et regarde la courbe se creuser.",
          "Limites pratiques : les rendements attendus sont très difficiles à estimer, et l'optimiseur de Markowitz est ultra-sensible à ces estimations (« maximiseur d'erreurs »). Dans la pratique, on contraint les poids, on utilise des estimations plus robustes, ou on se rabat sur des règles simples (équipondération, risk parity). Et en crise, les corrélations **montent** vers 1 : la diversification fonctionne moins quand on en a le plus besoin.",
        ],
        tool: 'portfolio',
        key: ['Risque du mélange < moyenne des risques si ρ < 1', 'Frontière efficiente : rendement maximal pour un risque donné', 'En crise, les corrélations montent'],
      },
      {
        id: 'pt-capm',
        title: 'CAPM, bêta et alpha',
        body: [
          "Le **CAPM** (Capital Asset Pricing Model, Sharpe, Lintner, Mossin, années 1960) répond à une question : quel rendement exiger d'un actif ? Si l'on peut diversifier le risque spécifique, le marché ne rémunère que le **risque systématique**, mesuré par le **bêta** (β) : E[R] = r_f + β × (E[R_m] − r_f). La différence (R_m − r_f) est la **prime de risque du marché** (historiquement quelques points par an pour les actions américaines).",
          "Le bêta mesure la sensibilité d'un actif au marché : β = Cov(R, R_m) / Var(R_m). Un bêta de 1 : l'actif bouge comme le marché. Bêta de 1,5 : amplifie de 50 % (tech, cycliques). Bêta de 0,5 : amortit (services publics, consommation de base). Bêta négatif : rare (or par moments). On l'estime par régression sur 2-5 ans de rendements hebdomadaires ou mensuels.",
          "L'**alpha** (de Jensen) est ce qui reste après avoir expliqué la performance par le bêta : α = R − [r_f + β(R_m − r_f)]. Un alpha positif signifie que le gérant a fait mieux que ce que son risque de marché justifiait. C'est le Graal de la gestion active, et il est rare : la majorité des fonds actifs ne battent pas leur indice après frais sur le long terme (les études SPIVA le documentent chaque année).",
          "Critiques : le CAPM suppose un seul facteur, des investisseurs rationnels et homogènes, des marchés sans friction. Empiriquement, les actions à faible bêta rapportent plus que prévu et celles à bêta élevé moins (anomalie de « faible volatilité »). Il reste un **cadre de pensée** : tout rendement supplémentaire a une origine, et si on ne la comprend pas, c'est probablement un risque qu'on ne voit pas.",
        ],
        key: ['E[R] = r_f + β × prime de risque du marché', 'Bêta = sensibilité au marché (risque non diversifiable)', 'Alpha = performance au-delà du risque de marché'],
      },
      {
        id: 'pt-perf',
        title: 'Mesurer la performance',
        body: [
          "Un gain brut ne dit rien : il faut le rapporter au risque. Le **ratio de Sharpe** = (R − r_f) / σ : le rendement excédentaire par unité de volatilité totale. Au-dessus de 1, c'est très bon ; 0,3 à 0,5 est typique pour les actions sur le long terme. Plus un Sharpe est élevé sur un historique court, plus il faut se méfier (voir le surapprentissage).",
          "Le **ratio de Sortino** remplace σ par la seule volatilité à la baisse. Le **ratio de Treynor** divise par le bêta plutôt que par σ, adapté à un portefeuille qui n'est qu'une part d'un ensemble diversifié. Le **ratio d'information** = alpha / tracking error : la régularité avec laquelle un gérant bat son indice de référence. Le **ratio de Calmar** = rendement annualisé / drawdown maximal.",
          "Comparer à un **benchmark** pertinent est essentiel. Un fonds d'actions technologiques qui fait +20 % quand l'indice Nasdaq fait +25 % a sous-performé, même si 20 % semble beau. Il faut aussi regarder les **frais** (un fonds à 2 % par an doit surperformer de 2 points juste pour égaler son indice) et la **persistance** : une bonne année ne prouve pas la compétence.",
          "Pour tes propres statistiques, l'onglet Portefeuille calcule déjà plusieurs de ces indicateurs. Le simulateur de cette leçon (dans le module précédent) montre que le portefeuille de meilleur Sharpe n'est pas forcément celui qui rapporte le plus : c'est celui qui rapporte le plus **par unité de risque**. Un Sharpe de 0,8 avec un levier peut produire le rendement d'un Sharpe de 0,3 plus risqué.",
        ],
        tool: 'perf',
        key: ['Sharpe = (R − r_f) / σ', 'Toujours comparer à un benchmark et après frais', 'Une bonne année ne prouve pas la compétence'],
      },
      {
        id: 'pt-facteurs',
        title: 'Facteurs et efficience des marchés',
        body: [
          "En 1992, **Fama et French** montrent que le bêta seul n'explique pas les rendements : deux autres facteurs comptent. La **taille** (SMB : les petites capitalisations ont historiquement rapporté plus que les grandes) et la **valeur** (HML : les actions à faible valorisation par rapport à leurs fonds propres ont rapporté plus que les actions de croissance). Carhart ajoute le **momentum** (les gagnants récents continuent un temps de surperformer). Plus tard : **qualité** (rentabilité, faible endettement) et **faible volatilité**.",
          "Ces facteurs sont des **primes de risque systématiques** (rémunération d'un risque que l'on porte) ou des **biais comportementaux** (exploités par ceux qui les évitent). Les produits « smart beta » proposent de s'exposer volontairement à un facteur. Attention : les primes factorielles ne sont pas stables ; la valeur a été décevante pendant une grande partie des années 2010 avant de rebondir en 2021-2022. Une prime n'est pas une garantie.",
          "L'**hypothèse d'efficience des marchés** (Fama, Nobel 2013) : les prix reflètent l'information disponible. Forme **faible** : le passé des prix ne permet pas de prédire (remet en cause l'analyse technique). Forme **semi-forte** : toute information publique est déjà dans les prix (remet en cause l'analyse fondamentale). Forme **forte** : même l'information privilégiée est intégrée (peu défendue). La finance comportementale (Kahneman, Thaler, Shiller) répond que les investisseurs ont des biais systématiques, créant des écarts durables.",
          "Que retenir ? Les marchés sont **difficiles à battre**, surtout après frais, et la plupart des opportunités évidentes disparaissent quand elles sont connues. Mais l'efficience est un idéal asymptotique : les crises, bulles et anomalies existent. Le message pour un investisseur individuel est pragmatique : le coût, la diversification et la discipline comptent plus que la prévision.",
        ],
        key: ['Fama-French : marché, taille, valeur (+ momentum, qualité)', 'Efficience faible / semi-forte / forte', 'Les primes de facteurs ne sont pas stables'],
      },
      {
        id: 'pt-var',
        title: 'VaR, stress tests et queues épaisses',
        body: [
          "La **Value at Risk** répond à une question simple : « Quelle perte ne devrais-je pas dépasser, avec x % de confiance, sur un horizon donné ? » Une VaR à 99 % sur 1 jour de 10 000 $ signifie : dans 99 % des jours, la perte est inférieure à 10 000 $ ; dans 1 % des jours (environ 2-3 jours par an), elle est supérieure. Trois méthodes : **paramétrique** (loi normale, formule rapide), **historique** (on rejoue les pertes passées), **Monte-Carlo** (on simule des scénarios).",
          "La VaR a un défaut majeur : elle ne dit **rien** de ce qui se passe au-delà du seuil. D'où l'**Expected Shortfall** (ou CVaR) : la perte moyenne **dans les cas où la VaR est dépassée**. Les régulateurs bancaires (Bâle) sont passés de la VaR à l'Expected Shortfall pour cette raison. Le simulateur calcule les deux.",
          "L'hypothèse normale est dangereuse : les marchés ont des **queues épaisses** (leptokurtisme). Selon la loi normale, un mouvement de −7 écarts-types ne devrait arriver qu'une fois en plusieurs milliards d'années ; pourtant les marchés en produisent régulièrement (krach de 1987 : −20 % en un jour). Taleb parle de « cygnes noirs » : des événements rares aux conséquences extrêmes que les modèles sous-estiment.",
          "D'où les **stress tests** : on applique à un portefeuille des scénarios extrêmes précis (taux +300 pb, actions −30 %, spreads +500 pb, rejouer 2008 ou 2020) sans se préoccuper des probabilités. Cas d'école : **LTCM** (1998), fonds dirigé par des Nobel, aux modèles sophistiqués et à fort levier ; la crise russe a provoqué des mouvements « impossibles » selon ses modèles, les pertes ont dépassé 4 milliards de dollars et la Fed a organisé un sauvetage par les banques. Un modèle n'est qu'une carte.",
        ],
        tool: 'var',
        key: ['VaR = perte seuil à x % de confiance', 'Expected Shortfall : la perte moyenne au-delà', 'Queues épaisses : les modèles normaux sous-estiment les krachs'],
      },
      {
        id: 'pt-alloc',
        title: 'Allocation d’actifs et rééquilibrage',
        body: [
          "De nombreuses études (Brinson, Hood, Beebower, 1986 et suivantes) attribuent l'essentiel de la **variabilité** des performances d'un portefeuille à l'**allocation d'actifs** (répartition entre actions, obligations, liquidités, immobilier, matières premières) plutôt qu'au choix des titres. Décider de la bonne répartition est donc la décision numéro un.",
          "Quelques approches : l'allocation **60/40** (60 % actions, 40 % obligations), historiquement équilibrée ; le portefeuille **tout-temps** (Dalio) qui mêle actions, obligations longues, obligations moyennes, or et matières premières pour résister à différents régimes (croissance, récession, inflation, déflation) ; la **risk parity**, qui pondère par le **risque** plutôt que par le capital, souvent avec du levier sur les obligations ; l'allocation **cœur-satellite** : un noyau passif peu cher, quelques paris actifs autour.",
          "Le **rééquilibrage** : avec le temps, les actifs qui montent prennent plus de poids. Revenir périodiquement à l'allocation cible (chaque année, ou quand un écart dépasse 5 points) oblige à **vendre ce qui a monté et acheter ce qui a baissé**, une discipline contre-intuitive mais qui maintient le risque désiré. Coût : frais et fiscalité.",
          "Le bon choix dépend de l'**horizon**, de la **tolérance au risque** (ce que tu supportes réellement lors d'un −30 %, pas ce que tu crois) et des **besoins**. 2022 a rappelé qu'aucune allocation n'est à l'abri. Le principe qui résiste : diversifier, minimiser les coûts, investir régulièrement, ne pas vendre en panique. L'outil « Intérêts composés » montre le poids de la durée.",
        ],
        tool: 'compound',
        key: ['L’allocation explique l’essentiel de la variabilité de performance', '60/40, tout-temps, risk parity, cœur-satellite', 'Rééquilibrer = vendre ce qui a monté'],
      },
    ],
    quiz: [
      { q: 'Une action varie de 1,5 % par jour en moyenne. Sa volatilité annualisée est environ…', options: ['1,5 %', '6 %', '24 %', '378 %'], answer: 2, why: '1,5 % × √252 ≈ 23,8 %.' },
      { q: 'Quand la corrélation entre deux actifs est de 1, la diversification…', options: ['Réduit fortement le risque', 'N’apporte aucun gain de risque', 'Double le risque', 'Supprime le risque'], answer: 1, why: 'Avec ρ = 1, le risque du mélange est la moyenne pondérée des risques.' },
      { q: 'Le bêta d’un actif mesure…', options: ['Son rendement moyen', 'Sa sensibilité au marché', 'Sa liquidité', 'Son dividende'], answer: 1, why: 'β = Cov(R, R_m) / Var(R_m) : le risque de marché non diversifiable.' },
      { q: 'Un fonds fait +20 % pendant que son indice de référence fait +25 %. Il a…', options: ['Surperformé', 'Sous-performé', 'Fait la même chose', 'On ne peut pas savoir'], answer: 1, why: 'On juge toujours par rapport à un benchmark pertinent.' },
      { q: 'Qu’apporte l’Expected Shortfall par rapport à la VaR ?', options: ['Il est plus simple à calculer', 'Il mesure la perte moyenne dans les cas où la VaR est dépassée', 'Il supprime le risque', 'Il remplace le bêta'], answer: 1, why: 'La VaR ne dit rien de la gravité au-delà du seuil ; l’ES la mesure.' },
      { q: '+50 % puis −50 % donnent au total…', options: ['0 %', '−25 %', '+25 %', '−50 %'], answer: 1, why: '1,5 × 0,5 = 0,75 : la moyenne arithmétique est trompeuse, la volatilité coûte du rendement composé.' },
      { q: 'Les facteurs de Fama-French ajoutent au marché…', options: ['Taille et valeur', 'Inflation et taux', 'Dividende et bêta', 'Volume et liquidité'], answer: 0, why: 'SMB (taille) et HML (valeur) ; le momentum a été ajouté par Carhart.' },
    ],
  },

  /* ============================ MICROSTRUCTURE ============================ */
  {
    part: 'Finance de marché',
    id: 'microstructure',
    title: 'Microstructure : comment un marché fonctionne vraiment',
    level: 'Intermédiaire',
    minutes: 40,
    intro: "Derrière le prix affiché se trouve une mécanique : carnet d'ordres, spreads, teneurs de marché, algorithmes. La comprendre évite des erreurs coûteuses, comme croire qu'un backtest sans frais reflète la réalité.",
    lessons: [
      {
        id: 'mi-carnet',
        title: 'Le carnet d’ordres',
        body: [
          "Sur une bourse électronique, chaque titre a un **carnet d'ordres** : la liste des ordres d'achat (**bid**, du plus haut au plus bas) et de vente (**ask** ou offer, du plus bas au plus haut). Le meilleur prix d'achat et le meilleur prix de vente forment la **fourchette** (le spread). Si le bid est 99,98 et l'ask 100,02, le spread est de 0,04 $. Le prix « affiché » est en général le dernier échange ou le milieu de fourchette.",
          "Les règles d'appariement sont **prix puis temps** : à prix égal, le premier arrivé est servi en premier. Un **ordre au marché** s'exécute immédiatement au meilleur prix disponible : il **consomme** la liquidité (on achète à l'ask, on vend au bid). Un **ordre à cours limité** fixe le prix maximal (achat) ou minimal (vente) acceptable ; il **apporte** de la liquidité mais peut ne jamais être exécuté.",
          "Un **ordre stop** devient un ordre au marché quand un seuil est franchi : il sert à limiter une perte, mais il s'exécute au prix suivant, pas au seuil. En cas de trou de cotation (annonces la nuit, krach éclair), l'exécution peut être **très inférieure** au seuil prévu : c'est le **gap**. Le **stop-limit** évite cela mais peut ne pas s'exécuter du tout. Aucun ordre ne garantit à la fois le prix et l'exécution.",
          "La **profondeur** du carnet (la quantité disponible à chaque niveau) détermine l'impact d'un gros ordre. Si seuls 500 titres sont proposés à l'ask et que tu en achètes 5 000, tu « manges » plusieurs niveaux de prix et ton prix moyen est plus élevé que le prix affiché. C'est invisible pour un petit investisseur sur Apple, mais déterminant sur des petites valeurs peu liquides.",
        ],
        key: ['Bid / ask / spread', 'Ordre marché = liquidité consommée, limite = liquidité apportée', 'Un stop n’est pas une garantie de prix'],
      },
      {
        id: 'mi-liquidite',
        title: 'Liquidité, spread et coûts cachés',
        body: [
          "Un marché est **liquide** si l'on peut acheter ou vendre rapidement, en grande quantité, sans faire bouger le prix. Trois indicateurs : le **spread** (plus il est faible, mieux c'est), la **profondeur** et le **volume**. Les grandes capitalisations (Apple, Microsoft) ont des spreads d'un centime ; certaines petites capitalisations ou obligations d'entreprise, de plusieurs pourcents.",
          "Le coût d'une transaction n'est pas que la commission : il y a le **demi-spread** (acheter à l'ask, revendre au bid fait perdre le spread entier), le **slippage** (écart entre le prix attendu et le prix obtenu), l'**impact de marché** (le fait de pousser le prix en passant un gros ordre), et les frais de plateforme et de change. Pour un trader très actif, ces coûts peuvent dépasser le gain moyen par transaction.",
          "Les **teneurs de marché** (market makers) affichent en permanence un prix d'achat et un prix de vente et gagnent le spread. En échange, ils prennent le risque de se retrouver avec un stock d'actifs qui chute (**risque d'inventaire**) et celui de traiter face à des acheteurs mieux informés (**sélection adverse**). Quand l'incertitude augmente, ils élargissent leur spread ou se retirent : la liquidité disparaît quand on en a le plus besoin.",
          "Conséquence pour toi : **un backtest sans coûts de transaction est faux** ; une stratégie qui gagne 0,1 % par trade avec 0,15 % de coûts perd de l'argent. Plus une stratégie trade souvent, plus elle est sensible aux coûts. Dans le Laboratoire de stratégies, pense toujours à vérifier si le rendement résiste à des frais réalistes, et à préférer des titres liquides.",
        ],
        key: ['Spread, slippage, impact : les vrais coûts', 'Market makers : liquidité en échange du spread', 'Un backtest sans coûts surestime la performance'],
      },
      {
        id: 'mi-lieux',
        title: 'Bourses, dark pools et séances',
        body: [
          "Aux États-Unis, une même action se négocie sur de nombreux lieux : NYSE, Nasdaq, Cboe, IEX, et des plateformes alternatives. La règle **Reg NMS** impose aux courtiers de chercher le **meilleur prix disponible** (best execution). Les ordres sont routés par des systèmes qui comparent les carnets. L'Europe a un système voisin (MiFID II) avec bourses, plateformes multilatérales (MTF) et internalisateurs.",
          "Les **dark pools** sont des plateformes où le carnet n'est pas visible avant l'exécution. Elles permettent aux grands investisseurs d'exécuter des blocs importants sans révéler leurs intentions (et sans faire bouger le prix). Une part importante des volumes échangés ne passe plus par les bourses « éclairées ». Critique : manque de transparence, risque de conflits d'intérêts.",
          "La séance a des temps forts : **pré-ouverture** (4 h-9 h 30 heure de New York), **séance principale** (9 h 30-16 h), **post-marché** (16 h-20 h). L'ouverture et la clôture sont des **enchères** qui concentrent beaucoup de volume : la clôture fixe les prix de référence utilisés par les fonds indiciels. Hors séance principale, la liquidité est faible et les spreads larges : prudence sur les ordres au marché.",
          "Le **paiement pour flux d'ordres** (PFOF) : certains courtiers sans commission transmettent les ordres de leurs clients à de grands teneurs de marché qui les rémunèrent. Le client ne paie pas de commission, mais la qualité du prix obtenu fait débat. Il est interdit au Royaume-Uni et très restreint dans l'Union européenne. Un bon réflexe : **si c'est gratuit, comprendre comment le service est financé**.",
        ],
        key: ['Reg NMS : meilleure exécution', 'Dark pools : blocs sans révéler l’intention', 'Hors séance principale : liquidité faible'],
      },
      {
        id: 'mi-hft',
        title: 'Trading haute fréquence et flash crash',
        body: [
          "Le **trading haute fréquence** (HFT) utilise des algorithmes et une infrastructure très rapide (microsecondes, serveurs placés près des bourses) pour faire un très grand nombre de transactions à très faible marge. Ses stratégies : tenue de marché automatisée, arbitrage entre plateformes, anticipation d'ordres. Il a réduit les spreads et amélioré la liquidité en temps normal, mais il fait débat : certains y voient un avantage injuste de vitesse.",
          "Le **6 mai 2010** (« flash crash »), le Dow Jones a perdu environ 1 000 points en quelques minutes avant de récupérer l'essentiel presque aussitôt. Un très gros ordre de vente automatisé de contrats futures, combiné au retrait des teneurs de marché automatisés, a asséché la liquidité ; certaines actions ont été échangées à des prix absurdes (de 0,01 $ à 100 000 $). Des **coupe-circuits** (arrêts de cotation temporaires) ont été renforcés depuis.",
          "Autre exemple : **Knight Capital**, le 1er août 2012. Une erreur de déploiement de logiciel a envoyé des ordres erronés pendant 45 minutes et causé environ 440 millions de dollars de pertes, ce qui a conduit la firme au bord de la faillite. Leçon pour tout développeur de robots (comme Warren) : un **bouton d'arrêt**, des **limites de risque** codées en dur et des tests en environnement simulé sont indispensables.",
          "Pour un investisseur particulier, la leçon est double. D'une part, tu ne peux pas rivaliser en vitesse : inutile d'essayer. D'autre part, ton horizon (jours, mois, années) n'est pas celui du HFT, et ton avantage est ailleurs : la patience, la discipline et la capacité à ne pas réagir au bruit.",
        ],
        key: ['HFT : liquidité en temps normal, fragile en crise', 'Flash crash du 6 mai 2010', 'Knight Capital : un bug logiciel = 440 M$ de pertes'],
      },
    ],
    quiz: [
      { q: 'Dans un carnet d’ordres, le spread est…', options: ['La différence entre meilleur prix de vente et meilleur prix d’achat', 'Le volume total échangé', 'Le prix de clôture', 'Une commission du courtier'], answer: 0, why: 'Spread = ask − bid : le coût de traverser le marché.' },
      { q: 'Un ordre stop déclenché lors d’un gap à l’ouverture s’exécute…', options: ['Exactement au seuil', 'Au prochain prix disponible, parfois bien en dessous', 'Jamais', 'Au prix de la veille'], answer: 1, why: 'Il devient un ordre au marché : le prix n’est pas garanti.' },
      { q: 'Pourquoi un backtest sans frais est-il trompeur ?', options: ['Il est trop rapide', 'Spread, slippage et impact érodent les gains, surtout pour les stratégies actives', 'Il n’utilise pas la volatilité', 'Il ignore le bêta'], answer: 1, why: 'Plus on trade, plus les coûts pèsent dans le résultat net.' },
      { q: 'Que fait un teneur de marché ?', options: ['Il affiche en continu un prix d’achat et de vente et gagne le spread', 'Il fixe le cours de clôture seul', 'Il garantit la hausse', 'Il émet les actions'], answer: 0, why: 'Il fournit de la liquidité en échange du spread, en portant le risque d’inventaire.' },
      { q: 'Quelle leçon de Knight Capital (2012) est la plus utile à un concepteur de robot ?', options: ['Trader plus vite', 'Prévoir un arrêt d’urgence et des limites de risque indépendantes du code de stratégie', 'Ne jamais utiliser d’algorithmes', 'Utiliser plus de levier'], answer: 1, why: 'Un bug a coûté environ 440 M$ en 45 minutes : le contrôle du risque doit être indépendant et automatique.' },
    ],
  },
];