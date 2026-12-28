// AintFlix seed catalog. Title names/cast are factual; every synopsis is an
// original paraphrase written for this project. Seed mode uses generated
// gradient poster art (hues) and open-license preview samples only — no
// copyrighted artwork or streams are bundled here.

import type { AgeMode, Episode, Preferences, Title, TitleType } from "./types";

// Compact row: [id, name, type, year, maturity, score, genres, cast, synopsis,
//   runtimeMin (movies) | seasons (series/anime), episodes (0 for movies),
//   kids (0/1), adult (0/1), popularity, hues, anime [sub, dub, simulcast]?]
type Row = [
  string, string, TitleType, number, string, number, string[], string[],
  string, number, number, 0 | 1, 0 | 1, number, [number, number],
  ([boolean, boolean, boolean] | undefined)?,
];

const RAW: Row[] = [
  // ---- Movies (32) ----
  ["dune-part-two", "Dune: Part Two", "movie", 2024, "PG-13", 8.5, ["Sci-Fi", "Adventure", "Action"], ["Timothée Chalamet", "Zendaya", "Rebecca Ferguson"], "A young heir hiding among desert nomads must choose between the woman he loves and a revenge that could ignite a holy war across the universe.", 166, 0, 0, 0, 96, [28, 45]],
  ["oppenheimer", "Oppenheimer", "movie", 2023, "R", 8.3, ["Drama", "Thriller"], ["Cillian Murphy", "Emily Blunt", "Matt Damon"], "The physicist who led the race to build the first atomic bomb watches his triumph curdle into suspicion, guilt, and political ruin.", 180, 0, 0, 1, 90, [18, 38]],
  ["the-dark-knight", "The Dark Knight", "movie", 2008, "PG-13", 9.0, ["Action", "Crime", "Drama"], ["Christian Bale", "Heath Ledger", "Aaron Eckhart"], "A masked vigilante and an idealistic prosecutor face a grinning anarchist determined to prove that anyone can be pushed into chaos.", 152, 0, 0, 0, 95, [220, 260]],
  ["inception", "Inception", "movie", 2010, "PG-13", 8.8, ["Sci-Fi", "Thriller", "Action"], ["Leonardo DiCaprio", "Joseph Gordon-Levitt", "Elliot Page"], "A thief who steals secrets from dreams takes one last impossible job: planting an idea inside a stranger's mind without being caught.", 148, 0, 0, 0, 92, [200, 240]],
  ["interstellar", "Interstellar", "movie", 2014, "PG-13", 8.7, ["Sci-Fi", "Drama", "Adventure"], ["Matthew McConaughey", "Anne Hathaway", "Jessica Chastain"], "With Earth slowly starving, a pilot leaves his children behind to search wormhole-linked worlds for a new home for humanity.", 169, 0, 0, 0, 93, [230, 280]],
  ["spider-verse", "Spider-Man: Across the Spider-Verse", "movie", 2023, "PG", 8.6, ["Animation", "Action", "Adventure"], ["Shameik Moore", "Hailee Steinfeld", "Oscar Isaac"], "A Brooklyn teen hero swings into a society of spider-people from many worlds and rebels when their rules demand a painful sacrifice.", 140, 0, 1, 0, 94, [340, 200]],
  ["paddington-2", "Paddington 2", "movie", 2017, "PG", 8.2, ["Family", "Comedy", "Adventure"], ["Ben Whishaw", "Hugh Grant", "Sally Hawkins"], "A polite bear saving for a special gift is framed for theft, and his found family must clear his name before the real culprit escapes.", 103, 0, 1, 0, 78, [10, 40]],
  ["toy-story", "Toy Story", "movie", 1995, "G", 8.3, ["Animation", "Family", "Comedy"], ["Tom Hanks", "Tim Allen", "Don Rickles"], "A cowboy doll's place as the favourite toy is threatened by a flashy space ranger who does not yet know he is a toy at all.", 81, 0, 1, 0, 88, [45, 200]],
  ["finding-nemo", "Finding Nemo", "movie", 2003, "G", 8.2, ["Animation", "Family", "Adventure"], ["Albert Brooks", "Ellen DeGeneres", "Alexander Gould"], "A timid clownfish crosses an ocean full of sharks, turtles, and jellyfish to rescue his son from a dentist's fish tank.", 100, 0, 1, 0, 87, [190, 160]],
  ["spirited-away", "Spirited Away", "movie", 2001, "PG", 8.6, ["Animation", "Fantasy", "Family"], ["Rumi Hiiragi", "Miyu Irino", "Mari Natsuki"], "A sulky girl wanders into a bathhouse for spirits and must work, remember her name, and free her parents before she is trapped forever.", 125, 0, 1, 0, 89, [160, 330]],
  ["shawshank-redemption", "The Shawshank Redemption", "movie", 1994, "R", 9.3, ["Drama", "Crime"], ["Tim Robbins", "Morgan Freeman", "Bob Gunton"], "Imprisoned for a crime he says he did not commit, a quiet banker builds friendships and a decades-long hope behind stone walls.", 142, 0, 0, 1, 91, [210, 30]],
  ["pulp-fiction", "Pulp Fiction", "movie", 1994, "R", 8.9, ["Crime", "Thriller", "Drama"], ["John Travolta", "Samuel L. Jackson", "Uma Thurman"], "Hitmen, a boxer, and a gangster's wife collide in a looping Los Angeles crime story told out of order.", 154, 0, 0, 1, 88, [0, 45]],
  ["parasite", "Parasite", "movie", 2019, "R", 8.5, ["Thriller", "Drama", "Comedy"], ["Song Kang-ho", "Lee Sun-kyun", "Cho Yeo-jeong"], "A poor family cons its way, one job at a time, into a wealthy household — until a hidden secret turns the scheme dangerous.", 132, 0, 0, 1, 86, [120, 60]],
  ["la-la-land", "La La Land", "movie", 2016, "PG-13", 8.0, ["Romance", "Drama", "Music"], ["Ryan Gosling", "Emma Stone", "John Legend"], "An aspiring actress and a stubborn jazz pianist fall for each other in Los Angeles while chasing dreams that pull them apart.", 128, 0, 0, 0, 76, [260, 320]],
  ["coco", "Coco", "movie", 2017, "PG", 8.4, ["Animation", "Family", "Fantasy"], ["Anthony Gonzalez", "Gael García Bernal", "Benjamin Bratt"], "A boy who dreams of music crosses into the Land of the Dead to learn why his family banned songs generations ago.", 105, 0, 1, 0, 85, [25, 290]],
  ["super-mario-bros-movie", "The Super Mario Bros. Movie", "movie", 2023, "PG", 7.0, ["Animation", "Adventure", "Comedy"], ["Chris Pratt", "Anya Taylor-Joy", "Charlie Day"], "Two plumber brothers are pulled into a mushroom kingdom and must help its princess stop a fire-breathing tyrant.", 92, 0, 1, 0, 90, [0, 210]],
  ["frozen", "Frozen", "movie", 2013, "PG", 7.4, ["Animation", "Family", "Fantasy"], ["Kristen Bell", "Idina Menzel", "Josh Gad"], "A fearless princess sets out with an ice seller and a chatty snowman to find her sister, whose powers froze their kingdom.", 102, 0, 1, 0, 84, [195, 260]],
  ["moana", "Moana", "movie", 2016, "PG", 7.6, ["Animation", "Adventure", "Family"], ["Auli'i Cravalho", "Dwayne Johnson", "Rachel House"], "A chief's daughter sails beyond the reef with a boastful demigod to restore a stolen heart and save her island.", 107, 0, 1, 0, 86, [185, 35]],
  ["top-gun-maverick", "Top Gun: Maverick", "movie", 2022, "PG-13", 8.2, ["Action", "Drama"], ["Tom Cruise", "Miles Teller", "Jennifer Connelly"], "A veteran pilot must train a new squad — including his late friend's son — for a mission almost no one expects to survive.", 130, 0, 0, 0, 91, [205, 25]],
  ["john-wick-chapter-4", "John Wick: Chapter 4", "movie", 2023, "R", 7.7, ["Action", "Thriller", "Crime"], ["Keanu Reeves", "Donnie Yen", "Bill Skarsgård"], "A retired assassin fights across Osaka, Berlin, and Paris for a duel that could finally buy his freedom.", 169, 0, 0, 1, 87, [275, 0]],
  ["get-out", "Get Out", "movie", 2017, "R", 7.8, ["Horror", "Mystery", "Thriller"], ["Daniel Kaluuya", "Allison Williams", "Bradley Whitford"], "A weekend meeting his girlfriend's parents turns deeply wrong for a photographer who notices the staff behaving very strangely.", 104, 0, 0, 1, 82, [150, 0]],
  ["a-quiet-place", "A Quiet Place", "movie", 2018, "PG-13", 7.5, ["Horror", "Thriller", "Drama"], ["Emily Blunt", "John Krasinski", "Millicent Simmonds"], "A family survives creatures that hunt by sound by living in near-total silence — with a baby on the way.", 90, 0, 0, 0, 80, [90, 200]],
  ["the-batman", "The Batman", "movie", 2022, "PG-13", 7.8, ["Action", "Crime", "Mystery"], ["Robert Pattinson", "Zoë Kravitz", "Paul Dano"], "In his second year of prowling Gotham, a young vigilante follows a riddle-leaving killer into the city's rotten core.", 176, 0, 0, 0, 89, [0, 220]],
  ["knives-out", "Knives Out", "movie", 2019, "PG-13", 7.8, ["Mystery", "Comedy", "Crime"], ["Daniel Craig", "Ana de Armas", "Chris Evans"], "When a famous novelist dies after his birthday party, a drawling detective sifts through a family where everyone is lying.", 130, 0, 0, 0, 84, [40, 140]],
  ["mad-max-fury-road", "Mad Max: Fury Road", "movie", 2015, "R", 8.1, ["Action", "Adventure", "Sci-Fi"], ["Tom Hardy", "Charlize Theron", "Nicholas Hoult"], "A drifter joins a war rig driver fleeing a tyrant across the desert in one long, thunderous chase.", 120, 0, 0, 1, 85, [25, 200]],
  ["inside-out-2", "Inside Out 2", "movie", 2024, "PG", 7.6, ["Animation", "Family", "Comedy"], ["Amy Poehler", "Maya Hawke", "Kensington Tallman"], "Puberty brings a wave of new emotions to headquarters, and Anxiety tries to rebuild a teenager's sense of self from scratch.", 96, 0, 1, 0, 92, [50, 300]],
  ["the-social-network", "The Social Network", "movie", 2010, "PG-13", 7.8, ["Drama"], ["Jesse Eisenberg", "Andrew Garfield", "Justin Timberlake"], "A Harvard student's dorm-room website explodes into a global platform, costing him the friendships that helped build it.", 120, 0, 0, 0, 74, [215, 190]],
  ["the-wild-robot", "The Wild Robot", "movie", 2024, "PG", 8.3, ["Animation", "Adventure", "Family"], ["Lupita Nyong'o", "Pedro Pascal", "Kit Connor"], "Shipwrecked on a wild island, a service robot learns to survive by becoming the adoptive mother of an orphaned gosling.", 102, 0, 1, 0, 88, [130, 45]],
  ["barbie", "Barbie", "movie", 2023, "PG-13", 7.0, ["Comedy", "Adventure", "Fantasy"], ["Margot Robbie", "Ryan Gosling", "America Ferrera"], "A doll living a perfect plastic life journeys to the real world and discovers both its joys and its sharp edges.", 114, 0, 0, 0, 83, [320, 200]],
  ["avatar-the-way-of-water", "Avatar: The Way of Water", "movie", 2022, "PG-13", 7.6, ["Sci-Fi", "Adventure", "Action"], ["Sam Worthington", "Zoe Saldaña", "Sigourney Weaver"], "A family on an alien moon flees old enemies and seeks refuge with a reef clan that lives by the rhythm of the sea.", 192, 0, 0, 0, 81, [190, 150]],
  ["jurassic-park", "Jurassic Park", "movie", 1993, "PG-13", 8.2, ["Action", "Adventure", "Sci-Fi"], ["Sam Neill", "Laura Dern", "Jeff Goldblum"], "Scientists tour a theme park of cloned dinosaurs, and a storm plus a greedy insider turns the preview into a fight to survive.", 127, 0, 0, 0, 89, [110, 40]],
  ["fellowship-of-the-ring", "The Lord of the Rings: The Fellowship of the Ring", "movie", 2001, "PG-13", 8.9, ["Fantasy", "Adventure", "Action"], ["Elijah Wood", "Ian McKellen", "Viggo Mortensen"], "A small hobbit inherits a ring of terrible power and sets out with eight companions to destroy it before its maker returns.", 178, 0, 0, 0, 93, [100, 45]],
  // ---- Series (22) ----
  ["breaking-bad", "Breaking Bad", "series", 2008, "TV-MA", 9.5, ["Crime", "Drama", "Thriller"], ["Bryan Cranston", "Aaron Paul", "Anna Gunn"], "A mild chemistry teacher with a terminal diagnosis starts cooking drugs to leave money behind, then discovers he is very good at being bad.", 5, 62, 0, 1, 97, [140, 40]],
  ["the-last-of-us", "The Last of Us", "series", 2023, "TV-MA", 8.8, ["Drama", "Action", "Horror"], ["Pedro Pascal", "Bella Ramsey", "Anna Torv"], "Twenty years after a fungal outbreak, a smuggler escorts a girl who might hold a cure across a ruined, dangerous America.", 2, 16, 0, 1, 94, [80, 20]],
  ["true-detective", "True Detective", "series", 2014, "TV-MA", 8.9, ["Crime", "Mystery", "Drama"], ["Matthew McConaughey", "Woody Harrelson", "Michelle Monaghan"], "Each season follows new detectives into a grim case that tests their beliefs as much as their investigative skill.", 4, 30, 0, 1, 80, [60, 220]],
  ["stranger-things", "Stranger Things", "series", 2016, "TV-14", 8.6, ["Sci-Fi", "Drama", "Mystery"], ["Millie Bobby Brown", "Finn Wolfhard", "David Harbour"], "A boy vanishes, a girl with strange powers appears, and a small town discovers a shadowy mirror-world leaking into its own.", 4, 42, 0, 0, 95, [0, 260]],
  ["wednesday", "Wednesday", "series", 2022, "TV-14", 8.5, ["Comedy", "Mystery", "Fantasy"], ["Jenna Ortega", "Emma Myers", "Catherine Zeta-Jones"], "A deadpan teenager sent to a school for outcasts investigates a monster mystery while reluctantly making friends.", 2, 16, 0, 0, 92, [270, 180]],
  ["the-office", "The Office", "series", 2005, "TV-14", 9.0, ["Comedy"], ["Steve Carell", "Rainn Wilson", "John Krasinski"], "A documentary crew films the small humiliations and quiet romances of a paper company run by a hopelessly needy boss.", 9, 201, 0, 0, 90, [210, 40]],
  ["friends", "Friends", "series", 1994, "TV-14", 8.9, ["Comedy", "Romance"], ["Jennifer Aniston", "Courteney Cox", "Matthew Perry"], "Six twenty-somethings in New York share coffee, apartments, breakups, and a couch that is somehow always free.", 10, 236, 0, 0, 89, [280, 30]],
  ["brooklyn-nine-nine", "Brooklyn Nine-Nine", "series", 2013, "TV-14", 8.4, ["Comedy", "Crime"], ["Andy Samberg", "Stephanie Beatriz", "Terry Crews"], "A talented but childish detective and his eccentric precinct solve cases under a captain who never cracks a smile.", 8, 153, 0, 0, 82, [200, 50]],
  ["the-mandalorian", "The Mandalorian", "series", 2019, "TV-14", 8.4, ["Sci-Fi", "Action", "Adventure"], ["Pedro Pascal", "Katee Sackhoff", "Carl Weathers"], "A lone bounty hunter in battered armour protects a mysterious child while old imperial remnants hunt them both.", 3, 24, 0, 0, 88, [35, 210]],
  ["loki", "Loki", "series", 2021, "TV-14", 8.2, ["Sci-Fi", "Drama", "Fantasy"], ["Tom Hiddleston", "Owen Wilson", "Sophia Di Martino"], "The god of mischief is arrested by time bureaucrats and recruited to chase a variant of himself through history.", 2, 12, 0, 0, 85, [150, 45]],
  ["sherlock", "Sherlock", "series", 2010, "TV-14", 9.1, ["Crime", "Mystery", "Drama"], ["Benedict Cumberbatch", "Martin Freeman", "Una Stubbs"], "A brilliant, rude consulting detective and his loyal doctor flatmate solve impossible cases in modern London.", 4, 13, 0, 0, 84, [220, 0]],
  ["avatar-the-last-airbender", "Avatar: The Last Airbender", "series", 2005, "TV-Y", 9.3, ["Animation", "Action", "Adventure", "Family"], ["Zach Tyler Eisen", "Mae Whitman", "Jack De Sena"], "A young monk who can bend air wakes after a century and journeys with friends to master the elements and end a war.", 3, 61, 1, 0, 91, [30, 200]],
  ["bluey", "Bluey", "series", 2018, "TV-Y", 9.4, ["Animation", "Family", "Comedy"], ["Dave McCormack", "Melanie Zanetti"], "An Australian cattle-dog pup turns everyday family moments into games full of imagination and heart.", 3, 154, 1, 0, 90, [200, 45]],
  ["andor", "Andor", "series", 2022, "TV-14", 8.4, ["Sci-Fi", "Action", "Drama"], ["Diego Luna", "Genevieve O'Reilly", "Stellan Skarsgård"], "A thief with nothing to lose is drawn into a rebellion taking shape in the shadows of a tightening empire.", 2, 24, 0, 0, 83, [20, 230]],
  ["mythbusters", "MythBusters", "series", 2003, "TV-PG", 8.3, ["Documentary", "Comedy"], ["Adam Savage", "Jamie Hyneman", "Kari Byron"], "Effects artists and engineers test urban legends with explosions, dummies, and cheerful scientific stubbornness.", 14, 282, 0, 0, 55, [45, 0]],
  ["only-murders-in-the-building", "Only Murders in the Building", "series", 2021, "TV-14", 8.1, ["Comedy", "Mystery", "Crime"], ["Steve Martin", "Martin Short", "Selena Gomez"], "Three true-crime obsessives in a grand New York apartment building start a podcast about a murder in their own halls.", 4, 40, 0, 0, 81, [340, 200]],
  ["anne-with-an-e", "Anne with an E", "series", 2017, "TV-PG", 8.6, ["Drama", "Family"], ["Amybeth McNulty", "Geraldine James", "R. H. Thomson"], "An imaginative orphan talks her way into the hearts of two reserved siblings on a Prince Edward Island farm.", 3, 27, 0, 0, 68, [100, 320]],
  ["heartstopper", "Heartstopper", "series", 2022, "TV-14", 8.5, ["Romance", "Drama", "Comedy"], ["Joe Locke", "Kit Connor", "William Gao"], "A gentle schoolboy falls for the kind rugby player seated beside him, and both learn what honesty about feelings costs.", 3, 24, 0, 0, 79, [320, 140]],
  ["cobra-kai", "Cobra Kai", "series", 2018, "TV-14", 8.4, ["Action", "Comedy", "Drama", "Sports"], ["Ralph Macchio", "William Zabka", "Xolo Maridueña"], "Decades after their famous karate match, two rivals reopen old wounds by teaching a new generation to fight.", 6, 65, 0, 0, 80, [0, 50]],
  ["downton-abbey", "Downton Abbey", "series", 2010, "TV-PG", 8.7, ["Drama", "Romance"], ["Hugh Bonneville", "Michelle Dockery", "Maggie Smith"], "An aristocratic family and their servants navigate love, loss, and a changing England from a great country house.", 6, 52, 0, 0, 66, [45, 260]],
  ["gilmore-girls", "Gilmore Girls", "series", 2000, "TV-PG", 8.2, ["Comedy", "Drama", "Romance"], ["Lauren Graham", "Alexis Bledel", "Kelly Bishop"], "A fast-talking mother and daughter in a quirky small town trade coffee, books, and boy trouble at high speed.", 7, 153, 0, 0, 74, [330, 90]],
  ["doctor-who", "Doctor Who", "series", 2005, "TV-PG", 8.5, ["Sci-Fi", "Adventure", "Drama"], ["David Tennant", "Matt Smith", "Jodie Whittaker"], "An eccentric time traveller and a succession of companions save worlds from inside a police box that is bigger within.", 14, 175, 0, 0, 78, [215, 280]],
  // ---- Anime (18) ----
  ["fullmetal-alchemist-brotherhood", "Fullmetal Alchemist: Brotherhood", "anime", 2009, "TV-14", 9.1, ["Action", "Adventure", "Drama", "Shonen"], ["Romi Park", "Rie Kugimiya", "Shinichiro Miki"], "Two brothers who paid a terrible price for forbidden alchemy search for a stone that might restore their bodies.", 1, 64, 0, 0, 90, [0, 210], [true, true, false]],
  ["attack-on-titan", "Attack on Titan", "anime", 2013, "TV-MA", 9.1, ["Action", "Drama", "Horror", "Shonen"], ["Yūki Kaji", "Yui Ishikawa", "Marina Inoue"], "Humanity hides behind enormous walls from man-eating giants, until one day a colossal figure kicks the gate in.", 4, 89, 0, 1, 94, [20, 120], [true, true, true]],
  ["death-note", "Death Note", "anime", 2006, "TV-14", 8.9, ["Mystery", "Thriller", "Drama"], ["Mamoru Miyano", "Kappei Yamaguchi", "Aya Hirano"], "A top student finds a notebook that kills anyone whose name is written in it, and a genius detective hunts him.", 1, 37, 0, 0, 88, [260, 0], [true, true, false]],
  ["demon-slayer", "Demon Slayer: Kimetsu no Yaiba", "anime", 2019, "TV-14", 8.6, ["Action", "Adventure", "Fantasy", "Shonen"], ["Natsuki Hanae", "Akari Kitō", "Hiro Shimono"], "A kind-hearted boy joins the demon slayer corps to avenge his family and cure his sister, now turned demon herself.", 4, 55, 0, 0, 93, [150, 340], [true, true, true]],
  ["jujutsu-kaisen", "Jujutsu Kaisen", "anime", 2020, "TV-14", 8.5, ["Action", "Fantasy", "Shonen"], ["Junya Enoki", "Yuma Uchida", "Asami Seto"], "A student swallows a cursed finger to save his friends and enrolls in a school that fights curses with curses.", 2, 47, 0, 0, 92, [280, 190], [true, true, true]],
  ["one-piece", "One Piece", "anime", 1999, "TV-14", 8.9, ["Action", "Adventure", "Comedy", "Shonen"], ["Mayumi Tanaka", "Kazuya Nakai", "Akemi Okamura"], "A rubber-bodied pirate captain gathers a loyal crew and sails toward the legendary treasure that would make him king.", 21, 1122, 0, 0, 95, [200, 0], [true, true, true]],
  ["naruto", "Naruto", "anime", 2002, "TV-PG", 8.4, ["Action", "Adventure", "Shonen"], ["Junko Takeuchi", "Noriaki Sugiyama", "Chie Nakamura"], "A loudmouthed orphan ninja with a fox spirit sealed inside him fights to earn his village's respect.", 5, 220, 0, 0, 86, [30, 220], [true, true, false]],
  ["spy-x-family", "Spy x Family", "anime", 2022, "TV-14", 8.3, ["Comedy", "Action", "Slice of Life", "Family"], ["Takuya Eguchi", "Atsumi Tanezaki", "Saori Hayami"], "A spy, an assassin, and a telepath form a pretend family for a mission, each hiding their secret from the others.", 2, 37, 0, 0, 89, [330, 150], [true, true, true]],
  ["frieren", "Frieren: Beyond Journey's End", "anime", 2023, "TV-14", 8.9, ["Adventure", "Drama", "Fantasy", "Slice of Life"], ["Atsumi Tanezaki", "Kana Ichinose", "Chiaki Kobayashi"], "An elven mage who outlived her hero party by decades retraces their journey to understand the humans she barely knew.", 1, 28, 0, 0, 87, [160, 260], [true, true, true]],
  ["cowboy-bebop", "Cowboy Bebop", "anime", 1998, "TV-14", 8.9, ["Sci-Fi", "Action", "Drama"], ["Kōichi Yamadera", "Unshō Ishizuka", "Megumi Hayashibara"], "Bounty hunters drift between planets chasing criminals, debts, and pasts that refuse to stay buried, all to a jazz beat.", 1, 26, 0, 0, 82, [220, 35], [true, true, false]],
  ["neon-genesis-evangelion", "Neon Genesis Evangelion", "anime", 1995, "TV-14", 8.5, ["Sci-Fi", "Drama", "Mecha"], ["Megumi Ogata", "Megumi Hayashibara", "Yūko Miyamura"], "Reluctant teenagers pilot giant bio-machines against attacking angels while the adults around them hide the real plan.", 1, 26, 0, 0, 80, [270, 120], [true, true, false]],
  ["steins-gate", "Steins;Gate", "anime", 2011, "TV-14", 8.8, ["Sci-Fi", "Thriller", "Drama"], ["Mamoru Miyano", "Asami Imai", "Kana Hanazawa"], "A self-styled mad scientist and his friends accidentally build a way to send messages into the past, with mounting costs.", 1, 24, 0, 0, 81, [190, 320], [true, true, false]],
  ["mob-psycho-100", "Mob Psycho 100", "anime", 2016, "TV-14", 8.6, ["Action", "Comedy", "Slice of Life"], ["Setsuo Itō", "Takahiro Sakurai", "Akio Ōtsuka"], "An overwhelmingly powerful psychic middle-schooler just wants to be normal and works for a fraudulent exorcist.", 3, 37, 0, 0, 79, [290, 60], [true, true, false]],
  ["haikyuu", "Haikyuu!!", "anime", 2014, "TV-PG", 8.7, ["Sports", "Comedy", "Drama", "Shonen"], ["Ayumu Murase", "Kaito Ishikawa", "Yū Hayashi"], "A short volleyball player with a huge jump teams up with his former rival to revive a fallen high-school squad.", 4, 85, 0, 0, 83, [25, 200], [true, true, false]],
  ["fruits-basket", "Fruits Basket", "anime", 2019, "TV-PG", 8.6, ["Romance", "Drama", "Slice of Life", "Fantasy"], ["Manaka Iwami", "Nobunaga Shimazaki", "Yuma Uchida"], "A kind girl moves in with a family cursed to turn into zodiac animals when hugged by the opposite sex.", 3, 63, 0, 0, 72, [340, 110], [true, true, false]],
  ["pokemon", "Pokémon", "anime", 1997, "TV-Y", 7.5, ["Animation", "Adventure", "Family", "Comedy"], ["Rica Matsumoto", "Ikue Ōtani", "Yūji Ueda"], "A young trainer and his electric partner travel from town to town, making friends and battling for badges.", 25, 1232, 1, 0, 85, [50, 0], [true, true, false]],
  ["re-zero", "Re:Zero - Starting Life in Another World", "anime", 2016, "TV-14", 8.2, ["Fantasy", "Drama", "Thriller", "Isekai"], ["Yūsuke Kobayashi", "Rie Takahashi", "Inori Minase"], "Transported to a fantasy kingdom, a teenager discovers he relives his own deaths and must learn from each brutal loop.", 3, 66, 0, 0, 78, [250, 330], [true, true, true]],
  ["vinland-saga", "Vinland Saga", "anime", 2019, "TV-MA", 8.8, ["Action", "Drama", "Adventure"], ["Yūto Uemura", "Kenshō Ono", "Akio Ōtsuka"], "A Viking boy raised on revenge grows into a man questioning whether violence can ever build the peaceful land he dreams of.", 2, 48, 0, 1, 84, [200, 90], [true, true, false]],
];

export const SEED_CATALOG: Title[] = RAW.map((r) => {
  const [id, name, type, year, maturity, score, genres, cast, synopsis,
    length, episodes, kids, adult, popularity, hues, anime] = r;
  const base: Title = {
    id, name, type, year, maturity, score, genres, cast, synopsis,
    kids: kids === 1, adult: adult === 1, popularity, hues, source: "seed",
  };
  if (type === "movie") return { ...base, runtimeMin: length };
  const episodic: Title = { ...base, seasons: length, episodes };
  if (type === "anime") {
    const [sub, dub, simulcast] = anime ?? [true, false, false];
    return { ...episodic, sub, dub, simulcast };
  }
  return episodic;
});

export const ALL_GENRES: string[] = Array.from(
  new Set(SEED_CATALOG.flatMap((t) => t.genres)),
).sort((a, b) => a.localeCompare(b));

// Verified legal open-license sample streams, used only as clearly-labelled
// preview placeholders in seed mode (never presented as the title itself).
export const PREVIEW_STREAMS: { label: string; url: string }[] = [
  { label: "Open-license preview sample: Big Buck Bunny (Blender Foundation, CC)", url: "https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4" },
  { label: "Open-license preview sample: Elephants Dream (Blender Foundation, CC)", url: "https://archive.org/download/ElephantsDream/ed_1024_512kb.mp4" },
  { label: "Open-license preview sample: Big Buck Bunny test stream (ExoPlayer test media)", url: "https://storage.googleapis.com/exoplayer-test-media-0/BigBuckBunny_320x180.mp4" },
  { label: "Open-license preview sample: Flower (CC0, MDN)", url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4" },
  { label: "Open-license preview sample: Big Buck Bunny 10s test clip (test-videos.co.uk)", url: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4" },
  { label: "Open-license preview sample: Sintel 10s test clip (Blender Foundation, CC)", url: "https://test-videos.co.uk/vids/sintel/mp4/h264/360/Sintel_360_10s_1MB.mp4" },
];

/** Small deterministic string hash (djb2) — stable across sessions. */
function hashOf(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

export function previewStreamFor(titleId: string): { label: string; url: string } {
  return PREVIEW_STREAMS[hashOf(titleId) % PREVIEW_STREAMS.length];
}

const EP_ADJ = ["Quiet", "Burning", "Hidden", "Golden", "Broken", "Second", "Last", "First", "Falling", "Rising", "Silent", "Scarlet", "Hollow", "Bright", "Distant", "Secret", "Paper", "Iron", "Velvet", "Midnight"];
const EP_NOUN = ["Signal", "Promise", "Door", "Garden", "Mirror", "Letter", "Storm", "Harbour", "Shadow", "Lantern", "Bridge", "Season", "Answer", "Thread", "Compass", "Echo", "Key", "River", "Crown", "Spark"];
const EP_SYNOPSES = [
  "A new challenge tests old loyalties as the story takes an unexpected turn.",
  "An unlikely alliance forms while a long-buried secret edges closer to the surface.",
  "Plans unravel, tempers flare, and a small decision carries outsized consequences.",
  "A journey outward becomes a reckoning with what was left behind.",
  "Rivals circle each other as the stakes quietly rise for everyone involved.",
  "A moment of calm gives way to a discovery that changes the road ahead.",
  "Trust is tested when help arrives from the last place anyone expected.",
  "Old wounds reopen as the past refuses to stay where it was buried.",
];

/**
 * Deterministic episode list for series/anime (movies return []).
 * Caps at 60 entries, distributed across seasons so a season selector always
 * has something to show even for very long-running shows.
 */
export function episodesFor(t: Title): Episode[] {
  if (t.type === "movie") return [];
  const seasons = Math.max(1, t.seasons ?? 1);
  const total = Math.max(seasons, t.episodes ?? seasons * 10);
  const returned = Math.min(total, 60);
  const perSeason = Math.floor(returned / seasons);
  const remainder = returned % seasons;
  const runtimeMin = t.type === "anime" ? 24 : 45;
  const out: Episode[] = [];
  for (let season = 1; season <= seasons; season++) {
    const count = perSeason + (season <= remainder ? 1 : 0);
    for (let episode = 1; episode <= count; episode++) {
      const h = hashOf(`${t.id}:s${season}e${episode}`);
      const subtitle = `The ${EP_ADJ[h % EP_ADJ.length]} ${EP_NOUN[Math.floor(h / EP_ADJ.length) % EP_NOUN.length]}`;
      out.push({
        season,
        episode,
        name: `Episode ${episode}: ${subtitle}`,
        runtimeMin,
        synopsis: EP_SYNOPSES[h % EP_SYNOPSES.length],
      });
    }
  }
  return out;
}

/**
 * Age gating: first the viewer's age mode, then the stricter of the saved
 * maturity cap. Kids = kids-flagged titles only; teen = no adult titles.
 */
export function ageFilter(
  titles: Title[],
  mode: AgeMode,
  maturityCap: Preferences["maturityCap"],
): Title[] {
  const apply = (list: Title[], rule: "kids" | "teen" | "all"): Title[] =>
    rule === "kids" ? list.filter((t) => t.kids)
    : rule === "teen" ? list.filter((t) => !t.adult)
    : list;
  const byMode = apply(titles, mode === "adult" ? "all" : mode);
  return apply(byMode, maturityCap);
}
