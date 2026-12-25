/* Lokale Zutatenprüfung ohne Datenbank: Schlüsselwörter, E-Nummern und ein kleines
   Lebensmittel-Lexikon. Wird vom Zutaten-Check genutzt und füllt Lücken, wenn
   Open Food Facts keine Analyse oder gar keine Zutatenliste hat. */
'use strict';

const RULES = (() => {
  // Tierisch, nicht vegetarisch: Fleisch, Fisch, Schlachtnebenprodukte.
  const MEAT = [
    'fleisch', 'rind', 'schwein', 'kalb', 'lamm', 'hammel', 'huhn', 'hähnchen', 'hühnchen',
    'pute', 'truthahn', 'ente', 'gans', 'wildschwein', 'speck', 'schinken', 'salami', 'wurst',
    'schmalz', 'talg', 'gelatine', 'fisch', 'lachs', 'thunfisch', 'sardelle', 'anchovis',
    'hering', 'makrele', 'kabeljau', 'garnele', 'shrimp', 'krabbe', 'muschel', 'tintenfisch',
    'hummer', 'fischsauce', 'fischöl', 'lab', 'tierisches lab', 'knochen',
    'brühe vom rind', 'hühnerbrühe', 'rinderbrühe', 'fleischextrakt', 'karmin', 'cochenille',
    'schellack', 'aspik', 'kollagen', 'chitosan', 'leberwurst', 'geflügelleber', 'blutwurst',
    // Gerichte und Sorten, die fast immer Fleisch oder Fisch enthalten
    'rentier', 'hirsch', 'reh', 'rippchen', 'ribs', 'rips', 'leberkäse', 'frikadelle',
    'bulette', 'döner', 'gyros', 'kebab', 'steak', 'schnitzel', 'gulasch', 'hackfleisch', 'mett',
    'herrensalat', 'fleischsalat', 'surimi', 'kaviar', 'carne', 'chicken nuggets', 'bolognese',
    'cordon bleu', 'bürgermeisterstück', 'tafelspitz', 'schwarte', 'schwartenmagen', 'kassler', 'leberknödel',
    // Französisch, Italienisch, Spanisch, Polnisch (Importware)
    'viande', 'viande de porc', 'poulet', 'boeuf', 'bœuf', 'jambon', 'poisson', 'maiale', 'pollo', 'manzo',
    'prosciutto', 'tonno', 'pesce', 'mięso', 'wieprzow', 'kurczak', 'jamón', 'cerdo', 'atún',
    // Hartkäse mit tierischem Lab
    'parmesan', 'parmigiano', 'grana padano', 'pecorino',
    // Englisch (Importware, USDA-Daten)
    'beef', 'pork', 'chicken', 'turkey', 'bacon', 'ham', 'lard', 'tallow', 'gelatin', 'anchovy',
    'tuna', 'salmon', 'shrimp', 'crab', 'lobster', 'oyster', 'clam', 'fish', 'meat', 'carmine',
    'shellac', 'rennet', 'collagen', 'bone broth', 'chicken broth', 'beef broth', 'poultry', 'duck', 'trout',
    'mackerel', 'sardine', 'octopus', 'squid', 'prawn', 'crustacean', 'mollusc', 'haddock', 'halibut', 'tilapia',
    // Fischarten, Meeresfrüchte, Innereien – stehen oft allein in der Liste („Sardinen, Olivenöl, Salz“)
    'seelachs', 'forelle', 'saibling', 'heilbutt', 'rotbarsch', 'seehecht', 'dorsch', 'pangasius', 'zander', 'karpfen',
    'flunder', 'seezunge', 'seeteufel', 'sprotte', 'wittling', 'dorade', 'wolfsbarsch', 'matjes', 'bückling',
    'scholle', 'goldbutt', 'pollack', 'barsch', 'brasse', 'schnapper', 'seewolf', 'thunfilet', 'froschschenkel', 'ochsenschwanz', 'kaisergranat',
    'hühnerpulver', 'freilandhuhn', 'freilandhühner', 'tierische fette', 'tierprotein', 'tierische proteine', 'black pudding', 'ziegenlamm', 'schaffleisch',
    'rogen', 'krake', 'krebstier', 'krebsfleisch', 'flusskrebs', 'taschenkrebs', 'languste', 'crevette', 'gamba', 'scampi', 'kalmar', 'sepia', 'sepien',
    'weichtier', 'schalentier', 'krustentier', 'weinbergschnecke', 'austern', 'pulpo', 'calamar', 'surströmming', 'nuoc mam',
    'geflügel', 'gänse', 'hühnerfett', 'hühnerfilet', 'hühnerklein', 'hühnerherz', 'hühnerhaut', 'wachtel', 'kaninchen', 'hirsch', 'ziegenfleisch',
    'naturdarm', 'innereien', 'schweineleber', 'kalbsleber', 'leberpastete', 'tierfett', 'tierisches fett', 'tierisches eiweiß', 'blutplasma', 'hämoglobin',
    'mortadella', 'bresaola', 'chorizo', 'pepperoni', 'kälberlab', 'karmesin', 'katsuobushi', 'bonito',
    // Niederländisch, Dänisch und weitere romanische Bezeichnungen
    'vlees', 'varken', 'garnaal', 'garnalen', 'zalm', 'tonijn', 'haring', 'kabeljauw', 'svinekød', 'oksekød', 'laks',
    'porc', 'volaille', 'canard', 'dinde', 'agneau', 'saumon', 'truite', 'cabillaud', 'crevettes', 'calmar', 'encornet',
    'crustacé', 'mollusque', 'anchois', 'foie gras', 'présure', 'suino', 'salmone', 'gamberi', 'acciughe', 'calamari', 'caglio',
    'gambas', 'mejillon', 'mejillón', 'merluza', 'cuajo', 'łosoś', 'tuńczyk'
  ];
  // Tierisch, aber vegetarisch: Milch, Ei, Honig & Co.
  const DAIRY_EGG = [
    'milch', 'vollmilch', 'magermilch', 'milchpulver', 'sahne', 'rahm', 'butter', 'butterreinfett',
    'käse', 'quark', 'joghurt', 'molke', 'molkenpulver', 'lactose', 'laktose', 'kasein',
    'casein', 'caseinat', 'milcheiweiß', 'milchzucker', 'buttermilch', 'kefir', 'ghee',
    'ei', 'eier', 'vollei', 'eigelb', 'eiklar', 'eiweiß vom huhn', 'hühnerei', 'eipulver',
    'honig', 'bienenwachs', 'gelée royale', 'propolis', 'lysozym', 'lanolin',
    // Käse- und Milchsorten
    'gouda', 'gruyère', 'gruyere', 'emmentaler', 'cheddar', 'mozzarella', 'feta', 'camembert',
    'brie', 'edamer', 'tilsiter', 'mascarpone', 'ricotta', 'skyr', 'schmand', 'crème fraîche',
    'eiscreme', 'pudding', 'trinkschokolade', 'mayonnaise', 'remoulade', 'raclette', 'halloumi',
    'lait entier', 'lait écrémé', 'au lait', 'lait en poudre', 'poudre de lait', 'fromage', 'beurre',
    'yaourt', 'œuf', 'oeuf', 'formaggio', 'latte intero', 'burro', 'uovo', 'leche', 'queso', 'mleko',
    'mléko', 'jogurt', 'iogurte', 'yogur',
    // Englisch
    'milk', 'cream', 'cheese', 'whey', 'yogurt', 'yoghurt', 'egg', 'eggs', 'honey', 'beeswax', 'nonfat dry milk',
    'milchprotein', 'eiklarpulver', 'eiweißpulver', 'flüssigei', 'frischei', 'hühnereiweiß', 'süßmolke', 'milcheiweiss',
    'schlagobers', 'topfen', 'frischkäse', 'hirtenkäse', 'provolone', 'gorgonzola', 'roquefort', 'havarti', 'manchego', 'paneer',
    'melk', 'boter', 'kaas', 'mælk', 'mjölk', 'smør', 'honing', 'lait', 'crème fraîche', 'caséine', 'lactosérum', 'miel',
    'latte', 'miele', 'huevo', 'queso', 'mantequilla', 'mléčn', 'мляко', 'молоко', 'masło', 'śmietan'
  ];
  // Kann pflanzlich oder tierisch sein.
  const MAYBE = [
    'aroma', 'natürliches aroma', 'mono- und diglyceride', 'emulgator', 'vitamin d3',
    'omega-3', 'glycerin', 'stearinsäure', 'l-cystein', 'natural flavor', 'natural flavors', 'mono and diglycerides'
  ];

  // E-Nummern: 'no' = nicht vegetarisch, 'veg' = tierisch aber vegetarisch, 'maybe' = unklar.
  const E = {
    E428: ['no', 'Gelatine'],
    E1000: ['no', 'Cholsäure (Rindergalle)'],
    E910: ['veg', 'Wachsester'],
    E963: ['veg', 'Tagatose (aus Milchzucker)'],
    E626: ['maybe', 'Guanylsäure'],
    E630: ['maybe', 'Inosinsäure'],
    E120: ['no', 'Karmin (aus Läusen)'],
    E441: ['no', 'Gelatine'],
    E542: ['no', 'Knochenphosphat'],
    E904: ['no', 'Schellack'],
    E901: ['veg', 'Bienenwachs'],
    E913: ['veg', 'Lanolin (Wollfett)'],
    E966: ['veg', 'Lactit (aus Milch)'],
    E1105: ['veg', 'Lysozym (aus Ei)'],
    E322: ['maybe', 'Lecithin (meist Soja, selten Ei)'],
    E422: ['maybe', 'Glycerin'],
    E430: ['maybe', 'Polyoxyethylenstearat'],
    E431: ['maybe', 'Polyoxyethylenstearat'],
    E470: ['maybe', 'Fettsäuresalze'],
    E471: ['maybe', 'Mono- und Diglyceride'],
    E472: ['maybe', 'Ester von Mono- und Diglyceriden'],
    E473: ['maybe', 'Zuckerester'],
    E474: ['maybe', 'Zuckerglyceride'],
    E475: ['maybe', 'Polyglycerinester'],
    E476: ['maybe', 'Polyglycerin-Polyricinoleat'],
    E477: ['maybe', 'Propylenglycolester'],
    E478: ['maybe', 'Lactylierte Fettsäureester'],
    E479: ['maybe', 'Thermooxidiertes Sojaöl'],
    E481: ['maybe', 'Natriumstearoyllactylat'],
    E482: ['maybe', 'Calciumstearoyllactylat'],
    E570: ['maybe', 'Stearinsäure'],
    E572: ['maybe', 'Magnesiumstearat'],
    E631: ['maybe', 'Inosinat (oft aus Fleisch/Fisch)'],
    E627: ['maybe', 'Guanylat (oft aus Fisch)'],
    E635: ['maybe', 'Ribonukleotide'],
    E640: ['maybe', 'Glycin'],
    E920: ['maybe', 'L-Cystein (oft aus Federn)'],
    E1518: ['maybe', 'Glycerintriacetat']
  };

  // Ein Pflanzenwort direkt vor dem tierischen Wort macht es pflanzlich: „Kokosmilch“,
  // „Kakaobutter“, „Soja-Joghurt“. Steht es nur irgendwo daneben („Kakao Milch“), zählt es nicht.
  const PLANT = 'soja|soy|hafer|oat|mandel|almond|kokos|coconut|reis|rice|erbsen|pea|cashew|pflanzen|plant|nuss|nut|kakao|cocoa|shea|erdnuss|peanut|dinkel|sonnenblumen|raps|kürbiskern|haselnuss|macadamia|pistazien';
  // Kennzeichnet einen Bestandteil als Ersatzprodukt: „vegane Wurst“, „pflanzliche Milchalternative“.
  const VEGAN_WORD = /(vegan|pflanzlich|vegetabil|veggie|fleischlos|plant[- ]based|dairy[- ]free)/;

  // Von Natur aus pflanzliche Lebensmittel – für Produkte, von denen nur der Name bekannt ist.
  const PLANT_FOODS = [
    'apfel', 'äpfel', 'rucola', 'birne', 'banane', 'kiwi', 'mango', 'ananas', 'orange', 'zitrone', 'limette',
    'mandarine', 'clementine', 'grapefruit', 'traube', 'beere', 'kirsche', 'pfirsich', 'aprikose',
    'pflaume', 'zwetschge', 'melone', 'avocado', 'dattel', 'feige', 'rosine', 'tomate', 'gurke',
    'paprika', 'zwiebel', 'schalotte', 'knoblauch', 'kartoffel', 'karotte', 'möhre', 'rübe', 'rote bete',
    'kohl', 'brokkoli', 'blumenkohl', 'spinat', 'zucchini', 'aubergine', 'kürbis',
    'pilz', 'champignon', 'artischocke', 'spargel', 'mais', 'erbse', 'bohne', 'linse', 'kichererbse',
    'edamame', 'tofu', 'tempeh', 'seitan', 'reis', 'quinoa', 'couscous', 'bulgur', 'hirse', 'polenta',
    'grieß', 'mehl', 'haferflocken', 'spaghetti', 'penne', 'fusilli', 'linguine', 'nuss', 'nüsse',
    'mandel', 'haselnuss', 'walnuss', 'cashew', 'erdnuss', 'pistazie', 'sesam', 'leinsamen', 'chia',
    'kerne', 'öl', 'essig', 'senf', 'salz', 'pfeffer', 'gewürz', 'kräuter', 'chili', 'jalape',
    'curry', 'zimt', 'tonka', 'zucker', 'sirup', 'agave', 'kaffee', 'espresso',
    'tee', 'wasser', 'saft', 'nektar', 'schorle', 'limonade', 'limo', 'cola', 'konfitüre', 'marmelade',
    'fruchtaufstrich', 'sauerkraut', 'oliven', 'kapern', 'ketchup', 'kakao', 'gin', 'wodka',
    'vodka', 'rum', 'whisky', 'tequila', 'korn', 'brandy', 'slivovitz', 'sljivovica', 'obstler', 'bier',
    'apple', 'banana', 'carrot', 'juice', 'rice', 'lentil', 'beans', 'oil', 'water', 'coffee', 'tea',
    'salt', 'sugar', 'flour', 'oats', 'almond', 'peanut', 'spice', 'tomato', 'potato',
    'kokos', 'maracuja', 'mandarin', 'hafer', 'ciabatta', 'baguette', 'dinkel',
    'roggen', 'weizen', 'gerste', 'buchweizen', 'soja', 'hummus', 'falafel', 'sauerteig'
  ];
  // Wein & Co. werden oft mit Gelatine, Hausenblase, Kasein oder Eiweiß geklärt.
  const FINED = /((?<!rein|apfel)wein(?!blä|blatt|ste?in|essig|traub|beer|brand|bergschn|hefe|säure|raute|gummi)(?!.*essig)|\bwines?\b|champagner|\bsekt\b|prosecco|\bcava\b|\bcidre|\bcider|riesling|\brosé\b|chardonnay|merlot|burgunder|sauvignon|cabernet|dornfelder|silvaner|müller-thurgau|lambrusco|chianti|rioja|primitivo)/;

  // Wörter, die nur so aussehen, als wären sie tierisch
  const FALSE_FRIENDS = /(hydrogen|creamy[- ]|joghurtkulturen|joghurtkultur|milchsäure|lactic acid|honigmelone|honeymelon|honey ?melon|honigbusch|butternut|butterbohne|butterkeks ?vegan|kokosnussmilch|leberblümchen|fischerman|eisbergsalat|eisen|eis(?=tee)|zuckerei|kefirkultur|joghurt ?- ?kultur|austern-?seitling|austernpilz|kakaobutter|fruchtfleisch|tomatenfleisch|kokosfleisch|honeybush|milchsauer|milchlinge|butterpilz|illipebutter|shea ?butter|butternuss|rahmapfel|lait (de|d’|d') ?(coco|soja|amande|avoine|riz)|latte di (cocco|soia|mandorla|riso|avena)|beurre de (cacao|karité|cacahu[eè]te)|burro di (cacao|karité)|mantequilla de cacahuete|cr[eè]me de (coco|marrons?|tartre)|cacaoboter|kokosmelk|sojamelk|(mikrobielles|vegetarisches|pflanzliches|mikrobielle) lab|ohne [a-zäöüß]+|(milch|laktose|lactose|gluten|ei|fett|zucker)-? ?(und (milch|laktose|lactose|gluten|ei) ?)?frei[a-z]*|gluten ?- ?und la[kc]tosefrei|(käse|butter|sahne|mozzarella|honig|joghurt|speck|schinken|hähnchen|hühner|rind|milch|parmesan|cheddar|fisch|rauch|karamell|butter-shane)[- ]?(geschmack|aroma|note)[a-z]*)/g;

  // Zusammengesetzte Lebensmittel: ein Pflanzenwort im Namen beweist hier nichts.
  const COMPOSITE = /(creme|cream|sahne|dessert|pudding|riegel|torte|kuchen|gebäck|keks|cracker|eintopf|pfanne|auflauf|(?<!frucht)aufstrich|schoko|choco|glace|drink|shake|protein|suppe|soße|sauce|salat|dip|pesto|fertig|gericht|menü|pizza|snack|müsli|porridge|vitalkost|diät)/;

  // Bekannte pflanzliche Zutaten (deutsche Namen der Open-Food-Facts-Taxonomie, ODbL, auf Wortkerne
  // gekürzt). Nur damit gilt ein Text als gelesen – „Краве мляко“ ist sonst scheinbar „vegan“.
  const VOCAB = 'landwirtschaft anbau herkunftsländer verfügbarkeit geschält gewürfelt getrocknet gehackt gemahlen vermahlen geröstet entölt acai aceite acerola acetyl acid acker acqua agavendicksaft agavensaft agua alanin alge alkohol aloe alpha amaranth amidon ammonium ananas antioxidation apfel aprikose arabica arbequina arganöl arginin aroma aromen aronia artischocke ascorbyl aspartat aubergine auszug avocado azúcar backpulver backtrieb ballaststoffe bamboo bambus bananen basilikum basmati beere beete beluga beta bete bibernelle biotin birne bloem blätter bockshornklee bohne borlotti borretsch boscs bourbon boysenbeersaft braune brennnessel brokkoli brotfrucht bulgur cabernet calamansi calcareum calcium cannellini canola cantaloupe capsaicin capsicum cardy carnaroli carobin carotin carrageen ceylon champignonpulver champignons chardonnay charentais chia chicor chikoreewurzel chili chilli chinin chipotle chlorella chlorid choi chrom citrullin clementine cobalamine cocoa coffee coffein corn couscous cranberries cranberrysaft cukier curry cyanocobalamin dattel diglyceride dill dinkel distel durian eau edamame edel edta einkorn eisen eiweiß emmer emulgator endivie erbse erdbeerpulver erdbeersaft ergocalciferol essig estragon farbstoff farina farine faser feigen fenchel feuchthalte fibre flageolette flocken flour fluorid folat frauenmantel freekeh fruchtmark fruchtmischung fruchtpu fruchtsaft fructose fruktose früchte füllstoff galgant gamay garam gardenie garlic garnacha gelee geliermittel gemüse gerste getreide gewürz ginseng glucane glukose glutamat glutamin gluten goji golden gordal gorria grapefruit gretschnewaja grieß grolleau guar guaven gummi gurke habanero hafer hagebutte hanf hanout harina hauptwurzel hefe heidelbeer hexahydrat himalaya himbeerdicksaft himbeerlikör himbeersaft himmalaja hirse histidin holunder hopfen huile illipebutter ingwer inosit inulin isoleucin jackfrucht jalapeno joghurtkulturen johannisbeersaft juice kaffe kakao kaki kalamata kalamon kalium kalooteh kamille kamut kapern karambole karamell kardamom karkadeblüten karotte kartoffel kastanie kefen kenta kerbel kerne kernöl khorasan khudri kiefern kirsch kiwi kleie kletten kohl kokosbutter kokosmilchgetränk kokosöl kolzaöl kombu konjak konservierung konzentrate koriander kornblume krause kresse kräuter kumquat kupfer kurkuma körnchen kümmel kürbis lakritz lambrusco laminaria langkorn langkörniger lattich lauch lavendel laver lebensmittel lecithin leindotteröl leinöl lemon liebstöckel limette lindenblüten linse lithothamnium litschi longan lorbeer lotuswurzel luchon lunga luzerne lysin löwenzahn maca macis madagaskar magnesium mais majoran malbec mali maltodextrin malvasia malvasier malve malz mandarine mandel mandlen mangan mango maniok manseng manzanilla maracujasaft margarine maronen masala matcha mate mazafati mediterranes medjool mehl melone merlot methionin meunier mikrobieller mikrobielles milchlinge millon minze mirabelle mispel mittelgrobes mizuame modena modifiziert mohn molybdän mono morchel most mourv mukimame muscadelle muscat muscovado muskat mädesüß möhre münchner mąka native natrium natron natur nektarine nelke nescafe nigari noir nori nour nukleotide nuss nüsse obst oelek oil okara okra oleic oleoresin olio olive onion orange oregano ornithin palm panax panthenol pantothenat papaya paprika parboiled pardina passionsfrucht paste pastinake pedrosillano pektin peperoni pepper perillaöl petersilie petit pfeffer pfifferling pfirsich pflanzenstanole pflanzenstearin pflanzenöle pflanzlich pflaume phosphat phyllochinon pidolat pilsner pilz pimpinelle pink pinot pinto piquillo piri pistazien pisto plantainbanane plavac polyethylenglycol pomelo popkorn porreesaft portobello poulsard premiumqualität primitivo prolin protein psyllium purpur pyridoxamin pyridoxin püree qualitativ queller quinoa quitte quorn rambutan rande raps rauch rebsorte reine reis reizker rettich rhabarber rice risotto robusta roggen rohes romanesco rooibos rosa roscoff rose rosine rosmarin roten rotes royal rucola runde röhrling rübe saat safflor saflorblüte saftkonzentrat sago salamino salat salbei sale salt salz salöl sambal samen sanddorn sangiovese satsuma sauerampfer sauerkraut sauvignon schabzigerklee schachtelhalm schafgarbe schale schalotte scharfe scheidling schiff schlüsselblume schutzglasur schwarzen schwarzes schwarztee schwarzwurzeln schwindling schüpplinge sciacarello sehr seifenkraut sein seitan seitling sel selen sellerie semmel sencha senf serin sesam shea sherry shiitake silberohr sirup soja sommer sonnenblumen sonnenblumöl sonnenhut spargel speise spice spinat spirulina spitz sprossen stabilisator stachelbart stachelbeersaft starch stein sternanis stockschwämmchen stärke stückige succinat sucre suet sugar suiker sukkari sulfat sultana sultaninen sumak sussholzwurzel säuerung säure sól süßblatt süßholzpulver süßungsmittel tabasco tahina tamarillo tamarinde tang tapioka taro tarwe tea tee teeblatt teff tempranillo tencha terrano teufelsdreck thai thiamin threonin thymian tocopheryl tofu tomato topinambur torula totentrompete traube trennmittel triticale trousseau tryptophan trüffel tulsi type tyrosin ungehärtete unjodiert valin vanille vanillin vegane vera verdickung verdot versetzt viii violette vitamin vogel vollkorn vollständig volvic vorgekochte vranac vugava wacholder wakame wald walliser wasabi wasser water wein weiss weizen weißem weißes wheat wild williams winter wirsing woda xanthan yeast zerkleinerte zichorien zimt zink zitrone zitrusfrucht zout zucchero zucchetti zucchini zucker zwiebel äpfel öle ölrübsenöl überzugsmittel';

  /* Allergene nach Anhang II der Lebensmittelinformationsverordnung, bei Nüssen und Getreide
     einzeln: [Kürzel, Gruppe, Name, Suchmuster]. Muster laufen auf Kleinschreibung. */
  // „Schalenfrüchte“ in allen Schreibweisen, die in echten Zutatenlisten stehen: getrennt (Schalen - früchte), vertippt oder
  // vom Foto falsch gelesen (Schalentrüchte, Schaleníruchte, schale früchten). Nicht: Schalenbereich, „Schale durch…“, „Schale richtig“.
  const SCHALEN = 'schalen ?-? ?fr[uü]e?ch(?!tfl)|schalen ?-? ?obst|schalen ?-? ?\\(?n[uü](?:ss|ß)|(?<![a-zäöüß])scha ?[li1] ?e(?!nbereich|nreich|ntier)[a-zà-ž]{0,4}r[a-zà-ž0\'-]{0,4}ch(?!nitt|schnitt)|(?<![a-zäöüß])schale[a-z]? ?[-.]? ?[fti]?r[a-zà-ž]{1,2}ch(?!tfl|tig|er|es|e )[a-z]';
  const ALLERGENS = [
    ['weizen', 'gluten', 'Weizen', '(?<!buch)weizen|(?<!buch)wheat|\\bblé\\b|froment|grano tenero|semola|seitan|(?<!mais-|reis-|hirse-|mais|reis|hirse)(couscous|bulgur|grieß)|graupen(?= ?\\(weizen)|kamut|emmer|einkorn'],
    ['roggen', 'gluten', 'Roggen', 'roggen|\\brye\\b|seigle|segale'],
    ['gerste', 'gluten', 'Gerste', 'gerste|barley|\\borge\\b|orzo|malzextrakt|malzmehl|malzsirup|\\bmalz\\b|gerstl|perlgraupen'],
    ['hafer', 'gluten', 'Hafer', 'hafer|\\boats?\\b|oatmeal|avoine|avena'],
    ['dinkel', 'gluten', 'Dinkel', 'dinkel|grünkern|\\bspelt\\b|épeautre|farro'],
    ['gluten', 'gluten', 'Gluten', '(?<!ohne |frei von |kein )gluten(?!frei|-frei| ?free)|glutenhaltig'],
    ['haselnuss', 'nuesse', 'Haselnuss', 'hasel(nuss|nüss|kern)|hazelnut|noisette|nocciol|avellana'],
    ['mandel', 'nuesse', 'Mandel', 'mandel(?!at)|almond|amande|mandorl|almendra|marzipan'],
    ['walnuss', 'nuesse', 'Walnuss', 'wal(nuss|nüss)|walnut|noix de grenoble|\\bnoci\\b'],
    ['cashew', 'nuesse', 'Cashew', 'cashew|kaschu|cajou|anacard'],
    ['pekannuss', 'nuesse', 'Pekannuss', 'pe[ck]an(?!t)'],
    ['paranuss', 'nuesse', 'Paranuss', 'para(nuss|nüss)|brazil nut|noix du brésil'],
    ['pistazie', 'nuesse', 'Pistazie', 'pista(z|ch|cch)'],
    ['macadamia', 'nuesse', 'Macadamia', 'ma[ck]adamia'],
    ['nuesse', 'nuesse', 'Schalenfrüchte', '(' + SCHALEN + '|(?<![a-zäöüß])(nuss|nüsse|nüssen|nusskern|nussmisch|nussmus|nussstück|nussmark)|tree nuts?|\\bnuts\\b|fruits à coque|frutta a guscio)'],
    ['erdnuss', 'erdnuss', 'Erdnuss', 'erd(nuss|nüss)|peanut|arachid|cacahu'],
    ['milch', 'milch', 'Milch', '(?<!soja|hafer|mandel|kokos|kokosnuss|reis|erbsen|cashew|dinkel|butter|ohne )milch(?!säure|frei|ner|sauer)|buttermilch|sahne|(?<!eis)rahm|(?<!kakao|shea|erdnuss|mandel|kokos|cashew|nuss|mango|illipe|salz|sal|soja)butter(?!nut|nuss|milch|kürbis|kohl|bohne|salat|keks-?geschmack|scotch)|käse(?!pappel)|quark|joghurt(?!kultur|geschmack)|yoghurt|molke|la[ck]tose(?!frei|-frei| ?free)|[ck]asein|laktalbumin|mascarpone|ricotta|mozzarella|gouda|cheddar|parmesan|parmigiano|grana padano|pecorino|emmentaler|feta(?![a-z])|schmand|crème fraîche|ghee|\\b(skimmed |whole |dry )?milk\\b|\\bcream\\b|\\bcheese\\b|\\bwhey\\b|\\blait\\b|lactosérum|beurre(?! de cacao)|fromage|\\blatte\\b|burro|formaggio|\\bleche\\b'],
    ['ei', 'ei', 'Ei', '(?<![a-zäöüß])ei(er)?(?![a-zäöüß])|vollei|eigelb|eiklar|hühnerei|(?<![a-zäöüß])ei(er)?[- ]?(pulver|weiß|weiss|dotter|likör|nudel|teigwaren)(?!pulver? aus)|flüssigei|trockenei|eipulver|albumin|lysozym|mayonnaise|\\beggs?\\b|\\bœufs?\\b|\\boeufs?\\b|\\buov[ao]\\b|\\bhuevo'],
    ['soja', 'soja', 'Soja', 'soja|soya|\\bsoy\\b|tofu|edamame|tempeh|\\bmiso\\b|tamari'],
    ['sesam', 'sesam', 'Sesam', 'sesam|sésame|tahin'],
    ['sellerie', 'sellerie', 'Sellerie', 'sellerie|celery|céleri|sedano'],
    ['senf', 'senf', 'Senf', 'senf|mustard|moutarde|senape'],
    ['lupine', 'lupine', 'Lupine', 'lupin'],
    ['fisch', 'fisch', 'Fisch', '(?<!tinten)fisch(?!er)|lachs|thunfisch|sardelle|sardine|anchov|hering|makrele|kabeljau|seelachs|forelle|dorsch|pangasius|kaviar|\\bfish\\b|\\btuna\\b|salmon|poisson|\\bthon\\b|tonno|worcester'],
    ['krebstiere', 'krebstiere', 'Krebstiere', 'krebs(?!ig)|krusten|garnele|shrimp|scampi|krabbe|hummer|langust|krill|crustac|prawn|lobster'],
    ['weichtiere', 'weichtiere', 'Weichtiere', 'weichtier|muschel|tintenfisch|kalmar|auster(?!npilz|nseitling)|schnecke(?!n?nudel)|mollus|calamar|squid|oyster(?! mushroom)'],
    ['sulfite', 'sulfite', 'Sulfite', 'sulfit|schwefeldioxid|schweflig|\\be ?22[0-8]\\b|sulphite|sulfur dioxide|sulphur dioxide']
  ];
  // Ab hier zählt alles bis zum Satzende nur als „kann Spuren enthalten“.
  const TRACE = '(kann|können)( [^.;:]{0,60})?( spuren| geringe mengen| anteile)|kann [^.;]{0,140}enthalten|(enthält|enthalten) (möglicherweise|ggf|eventuell|unter umständen)|spuren (von|anderer|weiterer)|(may|might)( also)? contain|traces? of|peut( également)? contenir|traces éventuelles|può contenere|puede contener|kan sporen|im (selben|gleichen) betrieb|in einem betrieb|auf (den ?selben|der ?selben) (anlagen|linie)';

  // Hinweise, die keine Zutaten sind: „Glutenfreier Hafer kann von Zöliakiebetroffenen …“
  const NOTES = /(hinweis: ?)?glutenfreier hafer kann[^.]*\.?|(frei von|ohne|free from|sans) (milch|ei|laktose|lactose|gluten|gelatine|tierische[nr]?)[^,.;()]*/g;

  const esc = (w) => w.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

  function words(text) {
    return text.toLowerCase().replace(/_/g, '').split(/[,;:()\[\]{}.\n]+/).map((s) => s.trim()).filter(Boolean);
  }

  // Kurze Wörter („ei“, „lab“) nur als ganzes Wort. Bis 5 Zeichen am Wortanfang oder -ende
  // („Rinderbrühe“, „Spareribs“), damit „Vitalgebäck“ nicht „Talg“ und „Studentenfutter“ nicht
  // „Ente“ enthält. Längere Wörter auch mitten im Kompositum („Vollmilchpulver“).
  // Einmal übersetzt: Die Prüfung läuft bei jeder Zutat über die ganze Liste.
  const compile = (list) => list.map((w) => {
    const W = esc(w);
    return [w, w.length <= 3 ? new RegExp(`(^|[^a-zäöüß])${W}([^a-zäöüß]|$)`)
      : w === 'ente' ? /(^|[^a-zäöüß])ente|flugente|pekingente/          // nicht „contenente“, „Patente“
      : w.length <= 5 ? new RegExp(`(^|[^a-zäöüß])${W}|${W}([^a-zäöüß]|$)`) : null,
      new RegExp(`(${PLANT})-?${W}`)];
  });
  const LISTS = { meat: compile(MEAT), dairyEgg: compile(DAIRY_EGG), maybe: compile(MAYBE) };

  const vocab = VOCAB.split(' ');
  const vocabLong = new RegExp(vocab.filter((w) => w.length > 3).join('|'));
  const vocabShort = new RegExp(`(^|[^a-zäöüß])(${vocab.filter((w) => w.length <= 3).join('|')})([^a-zäöüß]|$)|(öl|tee|samen|saft|pilz|blätter|blüten|saat|kraut|wurzel)([^a-zäöüß]|$)`);
  const known = (part) => vocabLong.test(part) || vocabShort.test(part);

  function matchList(part, list) {
    for (const [w, rx, plant] of list) {
      if (part.includes(w) && (!rx || rx.test(part)) && !plant.test(part)) return w;
    }
    return null;
  }

  const traceRx = new RegExp(TRACE);
  /** Trennt „Kann Spuren von … enthalten“ vom Rest → [Zutaten, Spuren], beides klein geschrieben. */
  function splitTraces(text) {
    let t = ' ' + text.toLowerCase().replace(/[_\u00ad]/g, '').replace(/\s+/g, ' ').replace(/(schalen|hasel|wal|erd|para|pe[ck]an|cashew|macadamia) ?[-‐‑–] ?(?=fr[uü]cht|n[uü](?:ss|ß)|kern)/g, '$1') + ' ', trace = '';
    for (let m, i = 0; i < 6 && (m = traceRx.exec(t)); i++) {
      const from = m.index;
      const rel = t.slice(from + 4).search(/[.!](?=\s|$|\*)|\*\s?aus |zutaten:/);
      const end = rel < 0 ? t.length : from + 4 + rel + 1;
      trace += ' ' + t.slice(from, end);
      t = t.slice(0, from) + ' . ' + t.slice(end);
    }
    return [t, trace];
  }

  /** Steht außer „Kann Spuren von …“ überhaupt eine Zutat im Text? */
  const hasIngredients = (text) => /[a-zäöüß\u0100-\uffff]{3}/.test(splitTraces(text)[0].replace(NOTES, ' '));

  /** Bewertet freien Zutatentext. Ergebnis: { level, hits:[{text, level, note}] } */
  function analyze(text) {
    const hits = [];
    const seen = new Set();
    let total = 0, read = 0;
    const add = (t, level, note) => {
      const k = t.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      hits.push({ text: t, level, note });
    };

    for (const raw of words(splitTraces(text)[0].replace(NOTES, ' '))) {
      const part = raw.replace(/\s+/g, ' ').replace(FALSE_FRIENDS, ' ');
      let eHit = false;
      for (const m of part.matchAll(/\be\s?-?(\d{3,4})[a-f]?\b/gi)) {
        const key = 'E' + m[1];
        eHit = true;
        if (E[key]) add(key, E[key][0], E[key][1]);
      }
      if (/[a-zäöüß\u0100-\uffff]{3}/.test(part)) { total++; if (eHit || known(part)) read++; }
      if (VEGAN_WORD.test(part)) continue;
      if (matchList(part, LISTS.meat)) add(cap(part), 'no', 'nicht vegetarisch');
      else if (matchList(part, LISTS.dairyEgg)) add(cap(part), 'veg', 'tierisch, vegetarisch');
      else if (!eHit && matchList(part, LISTS.maybe)) add(cap(part), 'maybe', 'Herkunft unklar');
    }

    const level = hits.some((h) => h.level === 'no') ? 'no'
      : hits.some((h) => h.level === 'veg') ? 'vegetarian'
      : hits.some((h) => h.level === 'maybe') ? 'unknown'
      : 'vegan';
    // read: Anteil der Zutaten, die wir als pflanzlich kennen – Maß dafür, wie sicher „vegan“ ist
    return { level, hits, read: total ? read / total : 0 };
  }

  /** Nur der Name ist bekannt: von Natur aus pflanzlich? → { word } | { fined: true } | null */
  function plantFood(name) {
    const n = name.toLowerCase();
    if (FINED.test(n)) return { fined: true };
    if (COMPOSITE.test(n)) return null;
    for (const w of PLANT_FOODS) {
      // Kurze Wörter nur allein („Tee“) oder am Wortende („Rapsöl“, „Meersalz“) – nicht „Teewurst“
      const found = w.length <= 3
        ? new RegExp(`(^|[^a-zäöüß])${esc(w)}([^a-zäöüß]|$)|${esc(w)}([^a-zäöüß]|$)`).test(n)
        : n.includes(w);
      if (found) return { word: w };
    }
    return null;
  }

  const allergenRx = ALLERGENS.map(([id, group, , rx]) => [id, group, new RegExp(rx)]);
  /** Welche Allergene nennt der Text – als Zutat und als Spur? → { contains: [], traces: [] } */
  function allergens(text) {
    let [t, trace] = splitTraces(text);
    t = t.replace(NOTES, ' ').replace(FALSE_FRIENDS, ' ');
    const find = (s) => allergenRx.filter(([, , rx]) => rx.test(s)).map(([id]) => id);
    const tidy = (ids) => ids.filter((id) => !(id === 'gluten' && ids.some((x) => x !== id && GROUP_OF[x] === 'gluten'))
      && !(id === 'nuesse' && ids.some((x) => x !== id && GROUP_OF[x] === 'nuesse')));
    const contains = tidy(find(t));
    return { contains, traces: trace ? find(trace).filter((id) => !contains.includes(id)) : [] };
  }
  /** Zerlegt den Zutatentext zum Hervorheben → [{ t, mark }]: 'no'/'veg' = tierisch, 'allergen', '' */
  function mark(text) {
    const lower = text.toLowerCase();
    if (lower.length !== text.length) return [{ t: text, mark: '' }];
    const m = traceRx.exec(lower), cut = m ? m.index : text.length;
    const out = [], add = (t, k) => { const l = out[out.length - 1]; if (l && l.mark === k) l.t += t; else out.push({ t, mark: k }); };
    for (const piece of text.slice(0, cut).split(/([,;:()\[\]{}]+|\.(?=\s))/)) {
      const part = piece.toLowerCase().replace(/_/g, '').trim().replace(FALSE_FRIENDS, ' ').replace(NOTES, ' ');
      let kind = '';
      if (part.length > 1 && !VEGAN_WORD.test(part)) {
        kind = matchList(part, LISTS.meat) ? 'no' : matchList(part, LISTS.dairyEgg) ? 'veg' : allergenRx.some(([, , rx]) => rx.test(part)) ? 'allergen' : '';
      }
      const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(piece);
      if (lead) add(lead, ''); if (core) add(core, kind); if (tail) add(tail, '');
    }
    if (cut < text.length) add(text.slice(cut), '');
    return out;
  }
  const GROUP_OF = Object.fromEntries(ALLERGENS.map(([id, group]) => [id, group]));

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /** Wie viele bekannte Lebensmittelwörter stecken im Text? Für die Plausibilität gelesener Fotos. */
  function knownWords(text) {
    const t = text.toLowerCase();
    const vocab = [...PLANT_FOODS, ...MEAT, ...DAIRY_EGG].filter((w) => w.length >= 4)
      .concat(['wasser', 'water', 'zucker', 'sugar', 'salz', 'salt', 'mehl', 'flour', 'eau', 'sucre', 'farine', 'sel ']);
    return new Set(vocab.filter((w) => t.includes(w))).size;
  }

  const isFined = (name) => FINED.test(name.toLowerCase());
  const isComposite = (name) => COMPOSITE.test(name.toLowerCase());

  // Rohdaten für die iOS-App (tools/export-rules.mjs schreibt daraus rules.json)
  const data = {
    meat: MEAT, dairyEgg: DAIRY_EGG, maybe: MAYBE, e: E, plantFoods: PLANT_FOODS,
    plant: PLANT, vocab: VOCAB, notes: NOTES.source, veganWord: VEGAN_WORD.source, fined: FINED.source,
    falseFriends: FALSE_FRIENDS.source, composite: COMPOSITE.source,
    allergens: ALLERGENS, trace: TRACE
  };

  return { analyze, hasIngredients, plantFood, isFined, isComposite, knownWords, allergens, mark, ALLERGENS, SCHALEN, E, data };
})();
