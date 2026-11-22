interface TimerConfig {
  label: string;
  /** Galaxy header constant name. Omit when using `seconds` directly. */
  galaxyConst?: string;
  /** Hardcoded seconds value used when the galaxy value is not a const. */
  seconds?: number;
  /** Optional annotation shown alongside the timer value. */
  note?: string;
}

const ZERG_RELEASE_SCALING = { label: "On release", summary: "Scales again by game minutes" };

export interface SummonVariantConfig {
  unitId: string;
  /** Column header shown for this variant. */
  label: string;
  /** stormmod dirs relative to battlegroundmapmods/ that contain this unit. */
  modPaths?: string[];
  /** XML path relative to GAMEDATA_DIR root; overrides the mod path lookup. */
  unitXmlRelPath?: string;
  /** Behaviors the map script adds at spawn, shown as extra ability rows. */
  affixes?: AffixConfig[];
  /** Ability descriptions keyed by button face, for abilities without gamestring text. Same placeholders as `AffixConfig.text`. */
  abilityText?: Record<string, string>;
  /** Extra scaling row for XP the map script grants outside the minute timer. */
  scalingNote?: { label: string; summary: string };
}

export interface AffixConfig {
  behaviorId: string;
  /** Used when the behavior has no button name. */
  name?: string;
  /** Row text. `{Effect:Id.Tag}` or `{Effect:Id.Tag@Attr}` reads a catalog value (Effect, Behavior, Validator). */
  text: string;
}

export interface SummonConfig {
  /** Card title shown above the variant columns. */
  label: string;
  /** stormmod dirs used as defaults for variants that do not override. */
  modPaths?: string[];
  /** Variants to render side-by-side. */
  variants: SummonVariantConfig[];
}

interface GalaxyRowConfig {
  label: string;
  galaxyConst: string;
  note?: string;
}

interface CatalogFieldConfig {
  id: string;
  field: string;
  /** Attribute that holds the number. Defaults to `value`. */
  attr?: string;
  /** Catalog tag prefix, such as `CBehavior`, for ids shared across catalogs. */
  tag?: string;
}

interface XmlRowConfig extends CatalogFieldConfig {
  label: string;
  /** Multiplies the catalog value, such as 100 for a fraction shown as a percent. */
  scale?: number;
}

export interface EffectCardConfig {
  label: string;
  /** Weapon, ability, effect, behavior or missile unit id. Damage, radius and period come from the effects below it. */
  startId: string;
  /** XML paths relative to GAMEDATA_DIR root; add catalogs outside the mod's standard files. */
  xmlRelPath?: string | string[];
  /** The attack deals no damage. */
  noDamage?: boolean;
  /** Extra .stormmod dirs whose standard catalogs the card reads. */
  modPaths?: string[];
  /** Overrides the derived period. */
  period?: CatalogFieldConfig;
  rows?: GalaxyRowConfig[];
  xmlRows?: XmlRowConfig[];
  /** Galaxy function the card links to. */
  code?: { galaxyFile: string; fn: string };
}

interface MechanicCodeBlockSpec {
  /** Path relative to GAMEDATA_DIR root. */
  galaxyFile: string;
  /** Substring to search for. Matching lines plus context are extracted. */
  matchPattern: string;
  contextLines?: number;
}

interface MechanicSpec {
  title: string;
  /** Prose shown above the rows. */
  intro?: string;
  /** [label, value] fact rows. */
  rows: [string, string][];
  codeBlockSpec?: MechanicCodeBlockSpec;
}

interface LoopConfig {
  objective: string;
  howToWin: string;
  reward: string;
  nextRound: string;
}

export interface ObjectiveConfig {
  title: string;
  description: string;
  /** Filename under site/static/images/battlegrounds/objectives/. */
  image: string;
}

export interface BattlegroundConfig {
  slug: string;
  name: string;
  franchise: string;
  /** Official flavor-text description from blizzard.com. */
  description: string;
  /** Official "Map Objectives" cards (image, title, description) from blizzard.com. */
  objectives: ObjectiveConfig[];
  /** Objective loop shown at the top of the page. */
  loop: LoopConfig;
  /** .stormmod dirs relative to battlegroundmapmods/ to scan. */
  modPaths: string[];
  timers: TimerConfig[];
  summons: SummonConfig[];
  effects?: EffectCardConfig[];
  /** Map-specific structure attacks and units. */
  structures?: Array<EffectCardConfig | SummonConfig>;
  /** Capture rewards of camps that send no laner, keyed by camp type. */
  campRewards?: Record<string, EffectCardConfig>;
  /** Camp titles that differ from the default for their camp type. */
  campNames?: Record<string, string>;
  /** Ability text for camp units, keyed by button face. `{Persistent:Id}` prints PeriodCount × period. */
  campAbilityText?: Record<string, string>;
  mechanics: MechanicSpec[];
}

const BOE = "heroesmapmods/battlegroundmapmods/battlefieldofeternity.stormmod/base.stormdata/libmlbd.galaxy";
const BBAY = "heroesmapmods/battlegroundmapmods/blackheartsbay.stormmod/base.stormdata/libbbay.galaxy";
const MAPM = "heroesdata.stormmod/base.stormdata/triggerlibs/mapmechanicslib.galaxy";
const GRDN = "heroesmapmods/battlegroundmapmods/gardenofterror.stormmod/base.stormdata/libgrdn.galaxy";
const MHTM = "heroesmapmods/battlegroundmapmods/hauntedmines.stormmod/base.stormdata/libmhtm.galaxy";
const MSHE = "heroesmapmods/battlegroundmapmods/infernalshrines.stormmod/base.stormdata/libmshe.galaxy";
const MLCP = "heroesmapmods/battlegroundmapmods/skytemple.stormmod/base.stormdata/libmlcp.galaxy";
const MSOC = "heroesmapmods/battlegroundmapmods/tombofthespiderqueen.stormmod/base.stormdata/libmsoc.galaxy";
const MSOC_H = "heroesmapmods/battlegroundmapmods/tombofthespiderqueen.stormmod/base.stormdata/libmsoc_h.galaxy";
const MTOD = "heroesmapmods/battlegroundmapmods/towersofdoom.stormmod/base.stormdata/libmtod.galaxy";
const VLSK = "heroesmapmods/battlegroundmapmods/volskayamechanics.stormmod/base.stormdata/libvlsk.galaxy";
const VOLV = "heroesmapmods/battlegroundmapmods/volskayadata.stormmod/base.stormdata/libvolv.galaxy";
const MSC2 = "heroesmapmods/battlegroundmapmods/warheadjunction.stormmod/base.stormdata/libmsc2.galaxy";
const MMAP = "heroesmapmods/battlegroundmapmods/alteracpass.stormmod/base.stormdata/libmmap.galaxy";
const MHMU = "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/libmhmu.galaxy";
const NPLD = "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/libnpld.galaxy";
const SCHO = "heroesmapmods/battlegroundmapmods/braxisholdout.stormmod/base.stormdata/libscho.galaxy";

export const BATTLEGROUNDS: BattlegroundConfig[] = [
  {
    slug: "battlefield-of-eternity",
    name: "Battlefield of Eternity",
    franchise: "Diablo",
    description: "Two Immortals are locked in a duel to the death. Help your Immortal prevail, and he’ll devastate your enemy’s forts.",
    objectives: [
      { title: "Battling Immortals", description: "The angel lieutenant Ilarian and the demon lord Beleth are locked in an endless war.", image: "battlefield-of-eternity-1.jpg" },
      { title: "Defeat the Enemy", description: "Aid your immortal ally against his foe to claim victory.", image: "battlefield-of-eternity-2.jpg" },
      { title: "Devastate Forts", description: "Rally to your immortal as he wreaks havoc on the enemy's forts!", image: "battlefield-of-eternity-3.jpg" },
    ],
    loop: {
      objective: "Two Immortals duel in the middle. Help yours and damage the enemy one.",
      howToWin: "Kill the enemy Immortal before yours dies.",
      reward: "Your Immortal pushes the enemy lane with the most Structure Health left. Its leftover Health becomes a Shield.",
      nextRound: "105s after the pushing Immortal dies.",
    },
    modPaths: ["battlefieldofeternity.stormmod", "heavenhell.stormmod"],
    timers: [
      { label: "First Immortal Spawn", galaxyConst: "libMLBD_gv_mMBossDuelInitialDelay_C" },
      { label: "Immortal Respawn", galaxyConst: "libMLBD_gv_mMBossDuelEventCooldown_C" },
      { label: "Spawn Warning", galaxyConst: "libMLBD_gv_mMBossDuelWarningDelayLong_C" },
    ],
    summons: [
      {
        label: "Immortal",
        modPaths: ["battlefieldofeternity.stormmod"],
        variants: [
          { unitId: "BossDuelLanerHeaven", label: "Laner" },
          { unitId: "BossDuelBossHeaven", label: "Objective" },
        ],
      },
    ],
    mechanics: [
      {
        title: "The duel",
        intro: "The Immortals fight in a small arena in the middle. When one drops to 50%, both freeze, go untargetable and fly to new spots, and the fight picks up again about 11s later. The first duel always goes south vs north, then east vs west. After the first round their starting location is random, and at 50% they will randomly pick new positions.",
        rows: [
          ["Winning team", "2 Regen Globes in the middle"],
          ["Push delay", "15s"],
        ],
        codeBlockSpec: {
          galaxyFile: BOE,
          matchPattern: "libMLBD_gv_mMBOEEventWinningTeam = libGame_gf_TeamNumberOfPlayer(UnitGetOwner(lv_winningUnit))",
          contextLines: 10,
        },
      },
      {
        title: "Leftover Health becomes a Shield",
        intro: "The pushing Immortal is a different unit, so the duel carries over a %, not raw Health. Win the duel at 60% and the pusher gets a Shield worth 60% of its max Health, on top of full Health.",
        rows: [
          ["Shield", "Pushing Immortal's max Health × winner's Health % at the end of the duel"],
        ],
        codeBlockSpec: {
          galaxyFile: BOE,
          matchPattern: "c_unitPropShieldsMax, lv_shieldMax",
          contextLines: 4,
        },
      },
      {
        title: "Duel XP",
        intro: "Both teams get the same total duel XP, but the losing team gets it in two parts.",
        rows: [
          ["Total", "750 + 35 per minute of game time"],
          ["Winning team", "All of it when the losing Immortal dies, to Heroes nearby"],
          ["Losing team", "The % Health the winning Immortal lost, right away. The rest when they kill the pusher."],
        ],
        codeBlockSpec: {
          galaxyFile: BOE,
          matchPattern: "lv_bossDuelLoserXPBalance = (libMLBD_gv_mMBOEXPValue * (lv_hPPercent / 100.0))",
          contextLines: 4,
        },
      },
      {
        title: "Immortal (duel)",
        intro: "An Immortal can't die in the duel. At 0 Health it falls and the other Immortal wins. Both Immortals fight each other and the enemy Heroes near them.",
        rows: [
          ["Ability damage", "Scales with game time"],
          ["Cleave", "1.5s after the cast, 200 damage to all enemies within 4.5 range, a knockback and a 0.5s stun. 14s cooldown. Cast when an enemy is within 4 range."],
          ["Explosions", "Marks up to 5 spots. Each explodes after 2s for 400 damage in 2 range and a 2s stun. A second volley follows 4s later. 14s cooldown. Cast when an enemy is within 8 range."],
          ["Explosion targets", "Heroes 6 to 8.5 range away first, then summons, then minions and mercs. Units closer than 6 range are skipped. Leftover spots land at random points 6 to 8.5 range away."],
          ["Shared cooldown", "After Explosions, Cleave waits at least 10s. After Cleave, Explosions waits at least 6s."],
          ["Against non-Heroes", "11× damage to minions and mercs, 3× to Structures, +50% to summons"],
        ],
      },
      {
        title: "Immortal (pushing)",
        intro: "The pushing Immortal's Basic Attack only hits Structures. Its abilities hit Heroes.",
        rows: [
          ["Basic Attack", "900 damage to Structures"],
          ["Cleave", "1.5s after the cast, 150 damage to all enemies within 4.5 range, a knockback and a 0.5s stun. 16s cooldown. Cast when a Hero is within 4 range, or 3 or more enemies are."],
          ["Explosions", "Up to 3 spots 6 to 8.5 range away, Heroes first. Each explodes after 2s for 200 damage in 2 range and a 2s stun. 16s cooldown."],
          ["Shared cooldown", "After Explosions, Cleave waits at least 10s. After Cleave, Explosions waits at least 6s."],
          ["Against non-Heroes", "11× damage to minions and mercs, 3× to Structures, +50% to summons"],
        ],
      },
    ],
  },
  {
    slug: "blackhearts-bay",
    name: "Blackheart's Bay",
    franchise: "Nexus",
    description: "Collect doubloons and pay the ghost pirate Blackheart to turn his guns on your enemies. If you see a cannonball flying your way… run!",
    objectives: [
      { title: "Collect Doubloons", description: "Attack Treasure Chests and Mercenaries to collect Doubloons.", image: "blackhearts-bay-1.jpg" },
      { title: "Turn in Doubloons", description: "Hand your Doubloons over to Blackheart or you will drop them all when you die!", image: "blackhearts-bay-2.jpg" },
      { title: "Bombard your Enemies", description: "After receiving enough Doubloons from your Team, Blackheart will bombard your Enemy's forts!", image: "blackhearts-bay-3.jpg" },
    ],
    loop: {
      objective: "Chests, skeleton camps, merc camps and enemy Heroes drop doubloons.",
      howToWin: "Pay Blackheart at his ship: 8 doubloons, +2 for each bombardment your team got. Turn-ins add up.",
      reward: "Blackheart fires 12 cannonballs at enemy Structures.",
      nextRound: "Chests come back 3:00 after the last chest of a round breaks.",
    },
    modPaths: ["blackheartsbay.stormmod"],
    timers: [
      { label: "First Chest Spawn", galaxyConst: "libBBAY_gv_mMBBCannonballsTreasureChestFirstTimerDur_C" },
      { label: "Chest Respawn", galaxyConst: "libBBAY_gv_mMBBCannonballsTreasureChestTimerMid_C2" },
    ],
    summons: [],
    structures: [
      {
        label: "Bombardment",
        startId: "BlackheartsCoreBombard",
        xmlRows: [
          { label: "Targets", id: "BlackheartsCoreBombardTargetSearch", field: "MaxCount" },
          { label: "Range", id: "BlackheartsCoreBombardTargetSearch", field: "Radius" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Doubloon collection",
        intro: "If you die, you drop half your doubloons (rounded down), and either team can pick them up.",
        rows: [
          ["Chest", "5, some while you hit it, the rest when it breaks"],
          ["Big skeleton camp", "3"],
          ["Small skeleton camp", "2"],
          ["Merc camp", "2"],
        ],
        codeBlockSpec: {
          galaxyFile: BBAY,
          matchPattern: "libBBAY_gv_mMBBDoubloonsDropped[lv_player] += (lv_count / 2)",
          contextLines: 8,
        },
      },
      {
        title: "Turn-in and cost",
        intro: "Turn-ins add up for your team, so you can pay the cost over several trips. The ship only takes what is still needed, and you keep the rest.",
        rows: [
          ["Cost", "8, then +2 after each of your team's bombardments"],
          ["While firing", "No turn-ins"],
        ],
        codeBlockSpec: {
          galaxyFile: BBAY,
          matchPattern: "libBBAY_gv_mMBBCannonballsBallsSubmitMaxCurrent[lp_team] += libBBAY_gv_mMBBCannonballsBallsSubmitMaxInc_C",
          contextLines: 8,
        },
      },
      {
        title: "Cannonballs",
        intro: "The ship fires 12 cannonballs at enemy Structures. Each one also hits enemies near the impact.",
        rows: [
          ["Damage", "3000 to the target. 2400 against Keeps, Keep-tier Structures and the Core."],
          ["Splash", "375 damage to enemy Heroes, minions and Structures within 4 range. Mercs take no splash damage."],
          ["Firing rhythm", "Volleys of 3 shots, 0.75s apart, with 6s between volleys"],
          ["In a town", "Outer Structures, then inner, then the town hall"],
          ["Core", "Only when nothing else is left"],
        ],
        codeBlockSpec: {
          galaxyFile: BBAY,
          matchPattern: "DistanceBetweenPoints(UnitGetPosition(lv_itBuilding), UnitGetPosition(lv_townHall)) > 10.0",
          contextLines: 10,
        },
      },
      {
        title: "Chest spawns",
        rows: [
          ["Round 1", "1 chest"],
          ["Rounds 2-4", "2 chests"],
          ["Round 5+", "3 chests"],
          ["Next round", "3:00 after the last chest breaks. Paused while Blackheart fires."],
        ],
        codeBlockSpec: {
          galaxyFile: BBAY,
          matchPattern: "void libBBAY_gf_InitializePatterns ()",
          contextLines: 20,
        },
      },
      {
        title: "Core",
        intro: "The Core defends itself against Heroes.",
        rows: [
          ["Effect", "70% slow for 1.5s and a knockback"],
        ],
      },
    ],
  },
  {
    slug: "cursed-hollow",
    name: "Cursed Hollow",
    franchise: "Warcraft",
    description: "It really is a horrible night to have a curse. Gather the Raven Lord’s tribute and make sure it’s the other team and not yours that has to suffer.",
    objectives: [
      { title: "Collect Tributes", description: "The Raven Lord will create Tributes periodically. Gather them for your team!", image: "cursed-hollow-1.jpg" },
      { title: "Curse Your Enemies", description: "Upon capturing three Tributes, the Raven Lord will curse your enemies!", image: "cursed-hollow-2.jpg" },
      { title: "Cursed Forts and Minions", description: "Cursed Forts will not attack, and cursed Minions are reduced to 1 Health.", image: "cursed-hollow-3.jpg" },
    ],
    loop: {
      objective: "The Raven Lord spawns one Tribute at a time. Pick them up for your team.",
      howToWin: "Be the first team to reach 3 Tributes. Each team keeps its count until it curses.",
      reward: "Curse for 70s: enemy Towers, Forts and Keeps stop shooting, enemy lane minions drop to 1 Health.",
      nextRound: "2:00-2:40 after the Curse ends.",
    },
    modPaths: ["cursedhollow.stormmod"],
    timers: [
      { label: "First Tribute Spawn", seconds: 180, note: "warning appears 30s earlier" },
      { label: "Tribute Respawn", galaxyConst: "libMapM_gv_mMRavenTributeSpawnTime_C", note: "±20s" },
      { label: "Post-Curse Tribute", seconds: 120, note: "2:00-2:40 after curse ends" },
      { label: "Curse Duration", galaxyConst: "libMapM_gv_mMRavenCurseDuration_C" },
      { label: "Tribute Warning", galaxyConst: "libMapM_gv_mMRavenSpawnWarningTimerTime_C" },
    ],
    summons: [],
    structures: [
      {
        label: "Curse",
        startId: "CursedHollowCoreCurse",
        period: { id: "CursedHollowCoreCurse", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [
          { label: "Range", id: "CursedHollowCoreCurseInitialSearchRandom", field: "Radius" },
          { label: "Armor", id: "CursedHollowCoreCurse", field: "AllArmorBonus" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Tribute timing",
        rows: [
          ["After a pickup", "50-90s"],
          ["After a Curse", "2:00-2:40"],
          ["Spot revealed", "15s after a pickup, 30s after a Curse"],
        ],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "mMRavenTributeSpawnTimeVariance * -1",
          contextLines: 8,
        },
      },
      {
        title: "Tribute spawn location",
        intro: "A Tribute never spawns on the same spot twice in a row. 3 in a row never all spawn in the same row, and no two in a set of 3 share a column.",
        rows: [
          ["Spots", "6, in a 2x3 grid"],
          ["First Tribute", "One of 2 fixed spots"],
        ],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "point libMapM_gf_MMRavenRandomSpawnPoint ()",
          contextLines: 75,
        },
      },
      {
        title: "The Curse",
        intro: "Enemy Towers, Forts and Keeps stop shooting and their lane minions drop to 1 Health. Only the cursing team resets its Tributes, so a team at 2 only needs 1 more next round.",
        rows: [
          ["Duration", "70s"],
          ["Per Tribute", "1 Regen Globe for the team that took it"],
        ],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "UnitBehaviorAdd(lv_structureUnit, \"RavenLordsCurseStructures\"",
          contextLines: 12,
        },
      },
    ],
  },
  {
    slug: "garden-of-terror",
    name: "Garden of Terror",
    franchise: "Nexus",
    description: "Horror sprouts in the Garden of Terror. Slay the Shamblers, summon Terrors in every lane, and follow your green thumb to victory!",
    objectives: [
      { title: "Seeds Spawn", description: "Queen Nightshade will periodically summon a Seed. Defeat its Shambler Defenders and gather it for your team!", image: "garden-of-terror-1.jpg" },
      { title: "Collect Seeds", description: "Upon gathering three Seeds, Garden Terrors will immediately burrow to each lane.", image: "garden-of-terror-2.jpg" },
      { title: "Garden Terrors", description: "Garden Terrors disable enemy towers and forts, so fight alongside them!", image: "garden-of-terror-3.jpg" },
    ],
    loop: {
      objective: "One Seed spawns at a time, guarded by Shamblers. Clear them, then channel the Seed.",
      howToWin: "Be the first team to reach 3 Seeds. Each team keeps its count until it summons.",
      reward: "Three Garden Terrors, one per lane. They push all lanes at once.",
      nextRound: "90-120s after the last Terror dies.",
    },
    modPaths: ["gardenofterror.stormmod", "gardenofterrordata.stormmod"],
    timers: [
      { label: "Laning Phase", galaxyConst: "libGRDN_gv_laningTimeAtGameStart_C", note: "warning starts here, Seeds spawn 30s later" },
      { label: "Objective Warning Lead", galaxyConst: "libGRDN_gv_seedSpawnTime_C", note: "time from warning to Seed spawn" },
    ],
    summons: [
      {
        label: "Garden Terror",
        variants: [
          {
            unitId: "VehiclePlantHorror",
            label: "Garden Terror",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/gardenofterrordata.stormmod/base.stormdata/gamedata/horrordata.xml",
          },
        ],
      },
    ],
    structures: [
      {
        label: "Queen's Curse",
        startId: "GardenCoreLignify",
        xmlRelPath: "heroesmapmods/battlegroundmapmods/gardenofterror.stormmod/base.stormdata/gamedata/lignifydata.xml",
        noDamage: true,
        period: { id: "GardenCoreLignify", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [
          { label: "Range", id: "GardenCoreLignifyInitialSearchRandom", field: "Radius" },
          { label: "Radius", id: "LignifyDelaySearch", field: "Radius" },
          { label: "Plant duration", id: "PlantHorrorPolymorph", field: "Duration", tag: "CBehavior" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Collecting Seeds",
        intro: "Shamblers guard each Seed. Kill them or pull them away, then channel the Seed. Taking it kills the Shamblers that are left.",
        rows: [
          ["First objective", "2:30, after a 30s warning"],
          ["Channel", "6s"],
          ["On pickup", "1 Regen Globe"],
        ],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "libGRDN_gv_seedsCollected[lv_team] >= libGRDN_gv_seedsNeeded_C",
          contextLines: 10,
        },
      },
      {
        title: "Seed respawn delay",
        rows: [
          ["After a pickup", "50-80s"],
          ["After the last Terror dies", "90-120s"],
        ],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "fixed libGRDN_gf_RandomCursedPacingSeedSpawnDelay",
          contextLines: 10,
        },
      },
      {
        title: "Seed spawn location",
        intro: "The next Seed always spawns on the opposite side of the last one.",
        rows: [
          ["Spots", "6"],
          ["Recent spots", "Never reused"],
          ["Top/bottom", "Never the same half 3 times in a row"],
        ],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "int libGRDN_gf_GetNextSeedSpawnLocation ()",
          contextLines: 30,
        },
      },
      {
        title: "Garden Terror lanes",
        rows: [
          ["Count", "3, one per lane"],
          ["Spawn", "Burrows to the front of its lane"],
        ],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "void libGRDN_gf_SpawnGardenTerrors",
          contextLines: 12,
        },
      },
      {
        title: "Garden Terror",
        intro: "Garden Terrors disable Structures with Overgrowth. Every Structure and Core in its range stops attacking, and the Terror deals triple damage to them. The effect ends when the Overgrowth dies.",
        rows: [
          ["Overgrowth", "Plant within 9 range. Structures and the Core within 9 range stop attacking. 25s cooldown."],
          ["Overgrowth plant", "4600 Health, loses 4% max Health per second (about 25s at most)"],
          ["Basic Attack vs. Structures", "3× damage while Overgrowth is on them"],
          ["Lignify", "Turns a target into a tree for 3s, −30% Movement Speed. 6s cooldown."],
          ["Sprint", "+30% Movement Speed for 3s. 14s cooldown."],
        ],
      },
    ],
  },
  {
    slug: "haunted-mines",
    name: "Haunted Mines",
    franchise: "Nexus",
    description: "Engage in necromancy for fun and profit as you collect the skulls of the undead and use them to raise your very own grave golem.",
    objectives: [
      { title: "Venture Underground", description: "The Haunted Mines will periodically open with an Undead Army underneath!", image: "haunted-mines-1.jpg" },
      { title: "Collect the Skulls", description: "Destroy the Undead and collect their Skulls to power your Golems!", image: "haunted-mines-2.jpg" },
      { title: "Unleash the Golems", description: "After the Army has been defeated, the Golems will arise for both teams! The more Skulls your team collects, the stronger your Golem!", image: "haunted-mines-3.jpg" },
    ],
    loop: {
      objective: "The mines open on a timer. Both teams go down to kill undead for Cursed Skulls.",
      howToWin: "Collect more skulls than the enemy. Skull counts reset each time the mines open.",
      reward: "Each team gets a Grave Golem that pushes a lane. More skulls make it stronger.",
      nextRound: "After both lane Golems die.",
    },
    modPaths: ["hauntedmines.stormmod"],
    campNames: { SiegeCamp1: "Sapper" },
    timers: [
      { label: "First Mine Warning", galaxyConst: "libMHtM_gv_mMUnderworldStartTime_C" },
      { label: "Mine Cooldown", galaxyConst: "libMHtM_gv_mMUnderworldEventCooldown_C", note: "runs 12s shorter, then prep starts" },
      { label: "Prep Phase", galaxyConst: "libMHtM_gv_mMUnderworldPrepDuration_C" },
      { label: "Golem Summon Delay", galaxyConst: "libMHtM_gv_mMUnderworldSummonedBossDuration_C" },
    ],
    summons: [
      {
        label: "Grave Golem",
        variants: [
          { unitId: "UnderworldSummonedBoss", label: "Lane" },
          { unitId: "UnderworldBoss", label: "Mines", unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml" },
        ],
      },
      {
        label: "Risen Miner",
        variants: [
          { unitId: "UnderworldMinion", label: "Melee", unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml" },
          { unitId: "UnderworldRangedMinion", label: "Ranged", unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Skull collection",
        intro: "Both teams collect skulls in the mines, and each team gets a Golem that scales with its skull count. When either team hits 55, the event ends and the lane Golems spawn.",
        rows: [
          ["Risen Miner", "2"],
          ["Grave Golem in the mines", "At 75%, 50% and 25% Health and on death, up to 38 total"],
          ["Cap", "55 per team"],
        ],
        codeBlockSpec: {
          galaxyFile: MHTM,
          matchPattern: "libMHtM_gv_mMUnderworldSkullCollected",
          contextLines: 8,
        },
      },
      {
        title: "Grave Golem (lane)",
        intro: "Each team's Grave Golem spawns 30s after the mines event ends and pushes its lane. Its Basic Attack only hits Structures. Each skull stack makes it stronger, but skulls give less past about 27.",
        rows: [
          ["Skull stacks", "floor(−0.0054n² + 1.2913n) for n skulls, e.g. 51 stacks at 50 skulls, 54 at 55"],
          ["Per stack", "+7% max Health and +7% damage"],
          ["Basic Attack", "Hits Structures"],
          ["Mega Smash", "2s after the cast, 150 damage and a 2s stun to all enemies within 4.5 range. 10s cooldown. Cast when an enemy Hero is within 4.5 range."],
          ["Binding Roots", "At enemy Heroes 4 to 8 range away. After 1.5s, roots enemies in 2 range for 3s: 50 damage on hit, then 40 per second. 15s cooldown."],
          ["Against non-Heroes", "Double damage to minions, mercs and summons. Mega Smash also deals double damage to Structures."],
        ],
        codeBlockSpec: {
          galaxyFile: MHTM,
          matchPattern: "-0.0054",
          contextLines: 10,
        },
      },
      {
        title: "Grave Golem (mines)",
        intro: "The neutral boss in the mines. It drops 8 skulls each time it falls below 75%, 50% and 25% Health, and 14 when it dies.",
        rows: [
          ["Mega Smash", "2s after the cast, 485 damage and a 2s stun to all enemies within 4.5 range. 10s cooldown."],
          ["Binding Roots", "At a point within 8 range. After 1.5s, roots enemies in 2 range for 3s: 160 damage on hit, then 80 per second. 15s cooldown."],
          ["Against non-Heroes", "Double damage to minions, mercs and summons"],
        ],
      },
    ],
  },
  {
    slug: "infernal-shrines",
    name: "Infernal Shrines",
    franchise: "Diablo",
    description: "A dark, destructive force threatens the Gardens of Hope, creatures made of equal parts mayhem and destruction. Harness their devastating might, or perish at the hands of the Punishers.",
    objectives: [
      { title: "Activate the Shrines", description: "The Infernal Shrines periodically gather power.  Activate them and prepare for a fight.", image: "infernal-shrines-1.jpg" },
      { title: "Defeat Guardians", description: "Slay 40 Guardians before the enemy team to bring forth a mighty Punisher.", image: "infernal-shrines-2.jpg" },
      { title: "Beware the Punisher", description: "Punishers have one of three devastating powers. Be careful, they focus on attacking Heroes above all else.", image: "infernal-shrines-3.jpg" },
    ],
    loop: {
      objective: "One of three Shrines activates. A Hero channels it to start the fight.",
      howToWin: "Kill 40 Guardians before the enemy team.",
      reward: "The winner gets a Punisher (Arcane, Frozen or Mortar) in the lane closest to the Shrine, and 2 Regen Globes.",
      nextRound: "The Shrine timer restarts when the Punisher dies.",
    },
    modPaths: ["infernalshrines.stormmod", "infernalshrinesdata.stormmod"],
    timers: [
      { label: "First Shrine Activation", seconds: 180, note: "after a 30s warning" },
      { label: "Next Shrine Delay", galaxyConst: "libMSHE_gv_mMDiabloShrinesShrineTimerDuration_C", note: "restarts when the Punisher dies" },
      { label: "Shrine Warning", galaxyConst: "libMSHE_gv_mMDiabloShrineWarningTimerLong_C" },
    ],
    summons: [
      {
        label: "Punisher",
        modPaths: ["infernalshrinesdata.stormmod"],
        variants: [{
          unitId: "MercPunisherLaner",
          label: "Punisher",
          affixes: [
            {
              behaviorId: "DiabloArcane",
              text: "Every {Behavior:DiabloArcane.Period}s, spawns an orb {Effect:DiabloArcanePlacementPersistentClose.PeriodicOffsetArray@X}, {Effect:DiabloArcanePlacementPersistentMid.PeriodicOffsetArray@X} or {Effect:DiabloArcanePlacementPersistentFar.PeriodicOffsetArray@X} range from the Punisher. After {Behavior:DiabloArcaneRandomizeTurnDirection.Duration}s, the orb spins a beam {Effect:DiabloArcaneSearchArea.RectangleHeight} long. The beam deals {Effect:DiabloArcaneDamage.Amount} damage every {Behavior:DiabloArcaneDamage.Period}s, {Effect:DiabloArcaneDamage.AttributeFactor%}% less to Structures. Orbs last {Behavior:DiabloArcaneTimedLife.Duration}s. Only on an Arcane Punisher.",
            },
            {
              behaviorId: "DiabloFrozen",
              text: "Every {Behavior:DiabloFrozen.Period}s, marks each enemy Hero within {Effect:DiabloFrozenInitialSearchArea.Radius} range and {Effect:DiabloFrozenInitialPersistent.PeriodCount} random spots near the Punisher. After {Effect:DiabloFrozenDelayPersistent.ExpireDelay}s, each mark deals {Effect:DiabloFrozenDamage.Amount} damage in {Effect:DiabloFrozenSearchArea.Radius} range and roots for {Behavior:DiabloFrozenRoot.Duration}s. Structures other than the Core are disabled for {Behavior:DiabloFrozenBuildingDisable.Duration}s instead. Only on a Frozen Punisher.",
            },
            {
              behaviorId: "DiabloMortar",
              text: "Every {Behavior:DiabloMortar.Period}s, picks up to {Effect:DiabloMortarInitialSearch.AreaArray@MaxCount} enemies within {Effect:DiabloMortarInitialSearch.Radius} range, Heroes first. Fires a shell at each target, then {Effect:DiabloMortarCreatePersistent.PeriodCount} more around it. No shells at targets within {Validator:DiabloMortarMinimumRange.Range} range. Each shell shows a {Effect:DiabloMortarCreateWarningPersistent.ExpireDelay}s warning, then deals {Effect:DiabloMortarDamage.Amount} damage in {Effect:DiabloMortarSearchArea.Radius} range. Only on a Mortar Punisher.",
            },
          ],
        }],
      },
      {
        label: "Guardian",
        modPaths: ["infernalshrinesdata.stormmod"],
        variants: [{ unitId: "CursedShrineMinion", label: "Guardian" }],
      },
    ],
    structures: [
      {
        label: "Frozen",
        startId: "DiabloCoreFrozen",
        modPaths: ["heavenhell.stormmod"],
        period: { id: "DiabloCoreFrozenCooldown", field: "Duration" },
        xmlRows: [
          { label: "First wave blasts", id: "DiabloCoreFrozenInitialPersistent", field: "PeriodCount" },
          { label: "Second wave blasts", id: "DiabloCoreFrozenSecondPersistent", field: "PeriodCount" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Shrine and Punisher rolls",
        intro: "The Shrine and Punisher type almost always differ from last round. You will see each Punisher type once before any type repeats.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: MSHE,
          matchPattern: "libMSHE_gv_mMISLastShrine",
          contextLines: 12,
        },
      },
      {
        title: "40 Guardians → Punisher",
        intro: "A Hero channels the Shrine to start it. Then both teams farm Guardians, and the first to 40 kills wins.",
        rows: [
          ["Guardians up at once", "10"],
          ["Refill", "Every 5s"],
          ["Reward", "Punisher + 2 Regen Globes"],
        ],
        codeBlockSpec: {
          galaxyFile: MSHE,
          matchPattern: "libMSHE_gv_mMDiabloShrineCursedEventTotal_C",
          contextLines: 10,
        },
      },
      {
        title: "Punisher",
        intro: "The Punisher pushes the lane closest to its Shrine. Its normal Basic Attack ignores Heroes. It goes after Heroes with Punish, then fixates on one for a few seconds and returns to its lane.",
        rows: [
          ["Basic Attack", "320 damage to minions, mercs, summons and Structures. Each hit kills lane minions and summons within 1 range of the target."],
          ["Punish", "Leaps to the nearest Hero or Town Gate within 10 range. On landing, 1 damage and a 1s stun in 3 range, and kills lane minions and summons. 15s cooldown, first use 5s after spawn."],
          ["Fixate", "After Punish, chases the nearest Hero within 10 range for up to 4s: 160 damage every 0.5s in 2 range, and reveals the target. Then it stands still for 1.25s. 10s cooldown."],
          ["Town Gates", "350 damage per hit during Fixate"],
          ["Slows", "Immune to slows and Attack Speed reductions"],
        ],
        codeBlockSpec: {
          galaxyFile: MSHE,
          matchPattern: "libMSHE_gv_mMDiabloShrinesPunisherPushLane = AILaneWaypointGetClosestLane",
          contextLines: 8,
        },
      },
      {
        title: "Arcane Punisher",
        intro: "Spawns orbs that sweep beams in a circle.",
        rows: [],
      },
      {
        title: "Frozen Punisher",
        intro: "Drops icy blasts on nearby Heroes and around itself.",
        rows: [
          ["Frozen blast", "Every 10s, marks each enemy Hero within 8 range and 5 random spots 3 to 7 range away. Each mark explodes after 2s for 120 damage in 3.25 range. +7 per minute of game time."],
          ["Root and disable", "Roots units for 1.5s. Disables Structures other than the Core for 3s."],
        ],
      },
      {
        title: "Mortar Punisher",
        intro: "Shells targets at range while it walks.",
        rows: [
          ["Mortar", "Every 3s, up to 2 targets within 12 range, Heroes first, then Structures, then minions. Skips targets within 4.5 range. 3 shells per target, 115 damage each in 1.5 range. +17 per minute of game time."],
        ],
      },
    ],
  },
  {
    slug: "sky-temple",
    name: "Sky Temple",
    franchise: "StarCraft",
    description: "Capture the ancient temples, defeat their guardians, and use their awesome power to destroy your enemy’s forts.",
    objectives: [
      { title: "Capture the Temples", description: "Temples will periodically activate. Stand within their grounds to capture their power!", image: "sky-temple-1.jpg" },
      { title: "Hold the Temples", description: "Stand firm and the Temple will unleash a blistering onslaught on your enemy's forts!", image: "sky-temple-2.jpg" },
      { title: "Defend the Temples", description: "Guardians will try to wrest control of their Temples from your team. Hold them off to keep the Temple's power for yourselves!", image: "sky-temple-3.jpg" },
    ],
    loop: {
      objective: "1 or 2 Temples activate. Stand on one to capture it.",
      howToWin: "The Temple only shoots while your team holds it uncontested.",
      reward: "Each Temple fires up to 45 shots at enemy Structures. Guardians spawn to take it back.",
      nextRound: "2:00 after all active Temples are done, with a 30s warning.",
    },
    modPaths: ["skytemple.stormmod", "skytempledata.stormmod"],
    timers: [
      { label: "First Temple", galaxyConst: "libMLCP_gv_mMSkyTempleFirstTempleStartTime_C" },
      { label: "Temple Phase Cooldown", galaxyConst: "libMLCP_gv_mMSkyTempleTempleCooldown_C" },
      { label: "Temple Warning", galaxyConst: "libMLCP_gv_mMSkyTempleTempleBlessWarningTimeLong_C" },
    ],
    summons: [
      {
        label: "Defender",
        variants: [
          { unitId: "TempleGuardianBoss", label: "Melee", unitXmlRelPath: "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapunitdata.xml" },
          { unitId: "TempleDefenderRanged", label: "Ranged", unitXmlRelPath: "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapunitdata.xml" },
        ],
      },
    ],
    effects: [
      {
        label: "Temple shot",
        startId: "LuxoriaTempleStage1Weapon",
        xmlRelPath: "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapobjectdata.xml",
        rows: [{ label: "Shots per Temple", galaxyConst: "libMLCP_gv_mMSkyTempleTempleTotalShots", note: "includes the final volley" }],
      },
      {
        label: "Final volley",
        startId: "LuxoriaTempleFinalBlast",
        xmlRelPath: "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapobjectdata.xml",
        rows: [{ label: "Shots", galaxyConst: "libMLCP_gv_mMSkyTempleTempleFinalShotCount_C" }],
        code: { galaxyFile: MLCP, fn: "libMLCP_gf_MMSkyTempleBlessTempleFinalBlast" },
      },
    ],
    structures: [
      {
        label: "Sandstorm",
        startId: "LuxoriaCoreTornadoTimedLife",
        xmlRelPath: [
          "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapunitdata.xml",
          "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapobjectdata.xml",
          "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarunitdata/luxbazaarbossdata.xml",
        ],
        period: { id: "TempleCoreTornado", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [
          { label: "Tornadoes", id: "LuxoriaCoreTornadoInitialPersistent", field: "PeriodCount" },
          { label: "Range", id: "TempleCoreTornado", field: "Range" },
          { label: "Seconds between hits", id: "TempleChampionTornadoDamageCooldown", field: "Duration" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Temple capture",
        intro: "Stand on the Temple to make it shoot. It only fires while your team holds it and no enemy Heroes contest it. After 40 shots, the last 5 fire on their own, even if you leave. The Temple itself can't be attacked.",
        rows: [
          ["Shot", "Hits one Structure at a time. Only hits Structures."],
          ["Final volley", "After a 4s charge, shots about 0.2s apart"],
          ["Scaling", "+20 damage per shot per minute of game time, set when the Temple activates"],
        ],
        codeBlockSpec: {
          galaxyFile: MLCP,
          matchPattern: "libGame_gf_CapturePointCreate(UnitLastCreated(), libMLCP_gv_mMSkyTempleTempleCaptureRadius_C",
          contextLines: 8,
        },
      },
      {
        title: "Cannon targets",
        rows: [
          ["Town order", "Fixed list per Temple. Next town only when the current one is dead."],
          ["In a town", "Closest Structure: outer buildings first, then the Fort or Keep group"],
          ["Core", "Only when every town on the list is gone and the Core isn't invulnerable"],
        ],
        codeBlockSpec: {
          galaxyFile: MLCP,
          matchPattern: "lv_townOuterLoop, UnitGetPosition(libMLCP_gv_mMSkyTemples",
          contextLines: 10,
        },
      },
      {
        title: "Temple activation order",
        intro: "The first 3 rounds are always the same. After that the game picks 1 or 2 Temples at random, with a few rules against repeats.",
        rows: [
          ["Round 1", "Top + Middle"],
          ["Round 2", "Bottom"],
          ["Round 3", "Top + Bottom or Middle + Bottom"],
          ["Rounds 4-5", "One gets 1 Temple, the other 2"],
          ["Round 6", "The Temples behind on activations"],
          ["Round 7+", "1 or 2 at random, never the same count 3 rounds in a row"],
          ["Same count as last round", "Avoids last round's Temples"],
        ],
        codeBlockSpec: {
          galaxyFile: MLCP,
          matchPattern: "void libMLCP_gf_MMSkyTempleNextTemplesLogic ()",
          contextLines: 90,
        },
      },
      {
        title: "Temple Guardians",
        intro: "Guardians wake up when a team starts to capture a Temple and attack both teams. The big Guardian comes first. Two Ranged Guardians join after 10 shots, and two more after 25.",
        rows: [
          ["Guardian Basic Attack", "Also hits other enemies in a 90° arc of 4 range for 40 damage. Double damage to mercs and summons."],
          ["Mighty Swing", "1.875s wind-up, then 280 damage in a 90° cone of 5 range with a knockback. 8s cooldown. Used when a Hero is within 7 range."],
          ["Guardian drop", "1 Regen Globe"],
          ["Ranged Guardian Basic Attack", "Double damage to minions, mercs, summons and Structures."],
        ],
      },
    ],
  },
  {
    slug: "tomb-of-the-spider-queen",
    name: "Tomb of the Spider Queen",
    franchise: "Diablo",
    description: "Slay your enemies and gather gems of magical power. Bring enough to the Spider Queen’s altar, and her skittering Webweavers will devour your foes.",
    objectives: [
      { title: "Collect Gems", description: "Enemy spider minions and Heroes drop magical Gems upon death. Gather as many as you can.", image: "tomb-of-the-spider-queen-1.jpg" },
      { title: "Turn in Gems", description: "Relinquish your Gems at one of the Spider Queen's Altars or you will drop them all when you die!", image: "tomb-of-the-spider-queen-2.jpg" },
      { title: "Summon Webweavers", description: "Whichever team turns in enough Gems first will unleash the Webweavers to destroy their enemy's defenses.", image: "tomb-of-the-spider-queen-3.jpg" },
    ],
    loop: {
      objective: "Enemy ranged minions drop 1 Gem, enemy Heroes drop 3.",
      howToWin: "Turn in Gems at the Altars until your team hits its target. It starts at 50.",
      reward: "Three Webweavers spawn 15s later, one per lane.",
      nextRound: "Altars open 15s after the last Webweaver dies.",
    },
    modPaths: ["tombofthespiderqueen.stormmod"],
    timers: [
      { label: "First Altar Activation", galaxyConst: "libMSOC_gv_mMTombSpiderQueenTreasureChestEventDelay_C" },
      { label: "Altar Reactivation", galaxyConst: "libMSOC_gv_mMTombSpiderQueenPostAuraWaitTime_C", note: "after all Webweavers die" },
      { label: "Webweaver Summon Delay", galaxyConst: "libMSOC_gv_mMTombSpiderQueenSoulEaterSummonTime" },
    ],
    summons: [
      {
        label: "Webweaver",
        modPaths: ["tombofthespiderqueen.stormmod"],
        variants: [{ unitId: "SoulEater", label: "Webweaver" }],
      },
      {
        label: "Spider",
        modPaths: ["tombofthespiderqueen.stormmod"],
        variants: [{ unitId: "SoulEaterMinion", label: "Spider" }],
      },
    ],
    structures: [
      {
        label: "Death Wave",
        startId: "TombCoreDeathWaveSearch",
        period: { id: "TombCoreDeathWave", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [
          { label: "Range", id: "TombCoreDeathWaveInitialSearchRandom", field: "Radius" },
          { label: "Width", id: "TombCoreDeathWaveSearch", field: "RectangleWidth" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Gems and cost",
        intro: "If you die, you drop all your Gems. Only your team can pick them up, and they disappear after 6s.",
        rows: [
          ["Ranged minion", "1"],
          ["Hero", "3 (Murky and each Lost Viking: 1)"],
          ["Carry cap", "100"],
          ["Target", "50, +5 for the team that summoned, max 80"],
        ],
        codeBlockSpec: {
          galaxyFile: MSOC_H,
          matchPattern: "libMSOC_gv_mMTombSpiderQueenActivationAmountStart_C = 50",
          contextLines: 8,
        },
      },
      {
        title: "Webweaver wave",
        rows: [
          ["Spawn", "3, one per lane, 15s after the turn-in"],
          ["Altars", "Closed while Webweavers live. Open 15s after the last one dies."],
        ],
        codeBlockSpec: {
          galaxyFile: MSOC,
          matchPattern: "libNtve_gf_CreateUnitsWithDefaultFacing(1, \"SoulEater\", c_unitCreateIgnorePlacement",
          contextLines: 10,
        },
      },
      {
        title: "Webweaver",
        intro: "A Webweaver walks to its lane at double Movement Speed. It is invulnerable and untargetable until it gets near enemy minions or Structures, and for 4s after. It loses Health every second until it dies. Its Basic Attack never targets Heroes, but Death Wave hits them.",
        rows: [
          ["Health loss", "100 every 1s, +1 per minute of game time"],
          ["Basic Attack", "Double damage to minions, mercs and Structures. Doesn't attack Heroes or summons."],
          ["Death Wave", "4s cast on a target within 10 range, Structures first, then Heroes. The wave travels 20 range and is 6 wide. 500 damage to each enemy in its path, 665 to minions and mercs. 7s cooldown."],
          ["Spawn Spiders", "2 Spiders, 2s cast. 20s cooldown."],
          ["Defensive Structures", "Deal 50% less damage to it"],
        ],
      },
      {
        title: "Spiders",
        intro: "Spiders fight in lane for 60s. They attack minions, mercs and Structures, never Heroes.",
        rows: [
          ["Basic Attack", "Double damage to minions, mercs and Structures."],
          ["Defensive Structures", "Deal 50% less damage to them"],
        ],
      },
    ],
  },
  {
    slug: "towers-of-doom",
    name: "Towers of Doom",
    franchise: "Warcraft",
    description: "Control the Bell Towers, capture the Altars, and break through the enemy Core’s impenetrable shield.",
    objectives: [
      { title: "Protected Cores", description: "Both Cores are protected by a barrier that cannot be attacked by Heroes. To be victorious, you must activate Altars.", image: "towers-of-doom-1.jpg" },
      { title: "Activate Altars", description: "Periodically Altars will rise across the battlefield. Activate them to have your Bell Towers fire upon the enemy's Core.", image: "towers-of-doom-2.jpg" },
      { title: "Claim Bell Towers", description: "Destroy your enemy's Towers to bring them under your team's control. The more Towers you have, the more damage an altar will do.", image: "towers-of-doom-3.jpg" },
    ],
    loop: {
      objective: "Heroes can't attack the enemy Core. Only Altars, Sappers and the Headless Horseman damage it.",
      howToWin: "Capture Altars when they rise.",
      reward: "Each Altar capture deals 1 Core damage, +1 per Bell Tower your team holds.",
      nextRound: "Next Altars after the respawn timer below.",
    },
    modPaths: ["towersofdoom.stormmod"],
    campNames: { SiegeCamp1: "Sapper" },
    timers: [
      { label: "First Altars", galaxyConst: "libMTOD_gv_mMToDScoringEventDelay_C" },
      { label: "Altar Respawn", galaxyConst: "libMTOD_gv_mMToDAltarRespawnDelay_C" },
      { label: "Altar Warning", galaxyConst: "libMTOD_gv_mMToDScoringAltarWarningTime_C" },
      { label: "Phase 2 Activates", galaxyConst: "libMTOD_gv_mMToDPhaseTwoDelay_C" },
    ],
    summons: [],
    effects: [
      {
        label: "Altar shot",
        startId: "MapEventRavenLordCannonLaunchMissile",
        rows: [{ label: "Shots per capture", galaxyConst: "libMTOD_gv_mMToDCoreShots_C", note: "+1 per Bell Tower held" }],
        code: { galaxyFile: MTOD, fn: "libMTOD_gf_MMToDAltarFireCannons" },
      },
    ],
    campRewards: {
      BossCamp1: {
        label: "Core volley",
        startId: "BossMercCampCannonLaunchMissile",
        rows: [{ label: "Shots", galaxyConst: "libMTOD_gv_mMToDBossCannonShots_C" }],
        code: { galaxyFile: MTOD, fn: "libMTOD_gf_MMToDBossCampFireCannons" },
      },
    },
    mechanics: [
      {
        title: "Core damage",
        intro: "Heroes can't attack the enemy Core. Only Altars, Sappers and the Headless Horseman damage it. If your team holds all 6 Bell Towers, your Core also shoots theirs.",
        rows: [
          ["Altar capture", "1 + 1 per Bell Tower held"],
          ["Headless Horseman", "4"],
          ["Sapper", "1 per Sapper that reaches the enemy base"],
          ["All 6 Bell Towers", "Every 6s, every 3s after 6 shots, until you lose a Tower"],
          ["Core Health", "40"],
          ["Core defense", "Shells enemies in its base for 150 damage, +25 per minute"],
        ],
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "void libMTOD_gf_MMToDAltarFireCannons",
          contextLines: 14,
        },
      },
      {
        title: "Waygates and Headless Horseman",
        intro: "Destroy an enemy Fort and its town switches sides and rebuilds as yours.",
        rows: [
          ["Bell Towers", "Forts until the Waygates open, then Keeps"],
          ["Waygates", "Usually 12:00. They wait for the current Altar round to end."],
        ],
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "void libMTOD_gf_MMToDBossCampFireCannons",
          contextLines: 10,
        },
      },
      {
        title: "Altar spawn patterns",
        intro: "The two Top Altars always come as a pair. Spawns 1 and 5 are the only 3-Altar spawns. The sets come from map data and are not yet verified in-game.",
        rows: [
          ["Sets", "Top pair, Middle, Bottom, Middle + Bottom, or 3 Altars (Top pair + Middle or Bottom)"],
          ["Other spawns 2-10", "The 4 smaller sets, no repeats until all 4 come up. Pool refills after spawn 6."],
          ["Spawn 11+", "Random small set, repeats possible"],
        ],
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "void libMTOD_gf_MMToDDefineNextAltarsandCreatePreviews ()",
          contextLines: 65,
        },
      },
      {
        title: "Headless Horseman",
        intro: "The boss camp. Capturing it fires 4 shots at the enemy Core, 1 damage each. Nothing walks down a lane. The camp respawns 5 minutes later.",
        rows: [
          ["Basic Attack", "180 damage to every enemy in a sweep in front of him, once per second. Double damage to summons."],
          ["Flying Head", "When a non-minion enemy is within 11 range, he throws his head. It flies for up to 6s and spits one fireball at an enemy within 8 range: 108 damage in 2.25 range, then 27 every 0.5s for 3s. 3s cooldown after the head returns."],
        ],
      },
      {
        title: "Sappers",
        intro: "The siege camp on this map. Captured Sappers walk down a lane and blow themselves up on enemy Structures. A Sapper that reaches the enemy base fires one shot at the Core for 1 damage, then dies.",
        rows: [
          ["Basic Attack", "45 damage every 1s at 4 range. Enemies within 1 range of the impact take 75%. Double damage to minions, mercs and summons."],
          ["Charge", "Sees an enemy Structure within 12 range, stops for 0.375s, then charges. Gains Movement Speed as it runs and takes no damage from Structures."],
          ["Explosion", "1,750 damage to Structures, 187 to other units in 2.25 range. Heroes take no damage."],
        ],
      },
    ],
  },
  {
    slug: "volskaya-foundry",
    name: "Volskaya Foundry",
    franchise: "Overwatch",
    description: "Capture control points to unlock a Protector mech controlled by two players at once.",
    objectives: [
      { title: "Capture Points", description: "Control points activate occasionally. Stand within them to capture them. Fully capturing a point grants you control of a giant mech.", image: "volskaya-foundry-1.jpg" },
      { title: "Control the Protector", description: "The Triglav Protector mech is controlled by two players: one pilot and one gunner. Work together!", image: "volskaya-foundry-2.jpg" },
      { title: "Destroy Everything", description: "The Protector's abilities deal incredible damage to structures and Heroes alike. Use it to lay waste to your enemy.", image: "volskaya-foundry-3.jpg" },
    ],
    loop: {
      objective: "A Capture Point activates in one of 3 spots.",
      howToWin: "Hold the point until capture hits 100%. Two Heroes then get in the Protector: one drives, one shoots.",
      reward: "The Triglav Protector, for 50s + 3s per minute of game time.",
      nextRound: "3:00 after the Protector dies.",
    },
    modPaths: ["volskayamechanics.stormmod", "volskayadata.stormmod"],
    campNames: { SiegeCamp1: "Turret", BruiserCamp3: "Heal" },
    campRewards: {
      BruiserCamp3: {
        label: "Healing Pulse",
        startId: "HealingPulseCastSet",
        noDamage: true,
        modPaths: ["overwatchdata.stormmod"],
        xmlRows: [
          { label: "Radius", id: "HealingPulseCastSearch", field: "Radius" },
          { label: "Duration (s)", id: "HealingPulse", field: "Duration", tag: "CBehavior" },
          { label: "Max Health per second (%)", id: "HealingPulseCreateHealerLife", field: "RechargeVitalFraction", scale: 100 },
          { label: "Max Mana per second (%)", id: "HealingPulseCreateHealerMana", field: "RechargeVitalFraction", scale: 100 },
        ],
      },
    },
    timers: [
      { label: "First Capture Point Cooldown", galaxyConst: "libVLSK_gv_mechanicInitialSpawnTimerDuration_C" },
      { label: "Capture Point Cooldown", galaxyConst: "libVLSK_gv_cooldownTimerDuration_C" },
      { label: "Capture Warning", galaxyConst: "libVLSK_gv_warningTimerDuration" },
      { label: "Protector Timed Life (base)", seconds: 50, note: "+3s per minute of game time" },
    ],
    summons: [
      {
        label: "Triglav Protector",
        variants: [
          {
            unitId: "VolskayaVehicle",
            label: "Pilot",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/maps/protectors.xml",
            abilityText: {
              VolskayaVehicleCharge: "Charge a target and deal {Effect:VolskayaVehicleChargeDamage.Amount} damage in an area. Non-Heroes take {Effect:VolskayaVehicleChargeDamage.AttributeFactor%}% increased damage.",
              VolskayaVehicleRocketFist: "Launch a Rocket Fist that deals {Effect:VolskayaVehicleRocketFistDamage.Amount} damage to the first Hero or Structure in its path. The rocket pushes away and Stuns Heroes for 1.5 seconds and disables Structures for 4 seconds. Instantly kills Minions in its path.",
            },
          },
          {
            unitId: "VolskayaVehicleGunner",
            label: "Gunner",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/maps/protectors.xml",
            abilityText: {
              VolskayaVehicleActivateParticleCannon: "Fire the Particle Cannon, dealing {Effect:VolskayaVehicleParticleCannonDamage.Amount} damage in an area.",
              VolskayaVehicleInitiateParticleCannon: "Start extending the range of the Particle Cannon. Reactivate to fire, dealing {Effect:VolskayaVehicleParticleCannonDamage.Amount} damage in the target area.",
              VolskayaVehicleSkyLaser: "Draw a line on the ground, dealing {Effect:VolskayaVehicleSkyLaserInitialDamage.Amount} damage. After 1 second, it explodes for {Effect:VolskayaVehicleSkyLaserSecondaryDamage.Amount} damage.",
              VolskayaVehicleTacticalStrikes: "Toggle to fire missiles at the cursor's location. Each missile deals {Effect:VolskayaVehicleTacticalStrikesDamage.Amount} damage but drains 1 Energy. Reactivate to stop firing. Deals {Effect:VolskayaVehicleTacticalStrikesDamage.AttributeFactor%}% less damage to Structures.",
            },
          },
        ],
      },
    ],
    structures: [
      {
        label: "Rocket Fist",
        startId: "VolskayaVehicleRocketFistImpactSetHero",
        period: { id: "VolskayaCoreRocketFist", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [
          { label: "Fists", id: "VolskayaCoreRocketFistInitialTargetSearch", field: "AreaArray", attr: "MaxCount" },
          { label: "Range", id: "VolskayaCoreRocketFistInitialTargetSearch", field: "Radius" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Capture Point",
        intro: "Capture progress never goes down, only control does. If the enemy contests at 99%, it goes to overtime.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: VLSK,
          matchPattern: "libVLSK_gv_capturePointContestTimeGoal_C = 3.0",
          contextLines: 8,
        },
      },
      {
        title: "Pilot and gunner",
        intro: "First Hero in drives, the second shoots. Swap moves you to the empty seat, but two Heroes can't trade seats.",
        rows: [
          ["Swap cooldown", "10s"],
          ["Leaving", "Another Hero can take the empty seat"],
        ],
        codeBlockSpec: {
          galaxyFile: VLSK,
          matchPattern: "UnitGetType(libGame_gf_UseVehicleVehicleUnit()) == \"VolskayaVehicle\"",
          contextLines: 10,
        },
      },
      {
        title: "Triglav Protector: pilot",
        intro: "The pilot moves the Protector and uses Charge, Rocket Fist and Shield Emitter. The timer starts when it spawns and keeps running while it is empty.",
        rows: [
          ["Duration", "50s + 3s per minute of game time, e.g. 80s at 10:00"],
          ["Basic Attack", "130 damage every 1.25s in 2 range. Double damage to Structures."],
          ["Charge", "0.5s cast, charges a target within 10 range and deals 160 damage within 2 range on arrival. Non-Heroes take 960. 8s cooldown."],
          ["Rocket Fist", "Fist in a line up to 16 range. 150 damage to the first Hero or Structure hit. Heroes are stunned and pushed for 0.5s to 1.94s (longer when closer). Structures are disabled for 4s. Minions in its path die. 14s cooldown."],
          ["Shield Emitter", "+25 Armor for 3s (+35 with Neural Link). Nearby allied Heroes get a 500 Shield for 3s. 16s cooldown."],
          ["Neural Link", "With both seats filled: +10 Armor, +50% Basic Attack damage, +25% ability damage, 25% faster cooldowns"],
        ],
        codeBlockSpec: {
          galaxyFile: VOLV,
          matchPattern: "UnitBehaviorSetDuration(libMapM_gv_vehicle[lv_pilotIndex].lv_unit_Vehicle, \"VehicleDragonTimedLife\"",
          contextLines: 6,
        },
      },
      {
        title: "Triglav Protector: gunner",
        intro: "The gunner fires the Protector's long-range weapons. Gatling Cannon uses Energy: 32 max, 3.5 per second while not firing.",
        rows: [
          ["Particle Cannon", "Activate to charge. Range grows from 4 to 19 over 3s. Reactivate to fire for 190 damage within 2.5 range of the target point. 4s cooldown."],
          ["Gatling Cannon", "Toggle. Fires a missile every 0.125s at a point within 10 range, 38 damage to the nearest enemy there, 1 Energy each (4s at full Energy). 50% less damage to Structures. Other gunner abilities are disabled while it fires."],
          ["Scorching Laser", "Line 12 range long, starting within 10 range. 60 damage, then it explodes after 1s for 380 damage. 10s cooldown."],
        ],
      },
    ],
  },
  {
    slug: "warhead-junction",
    name: "Warhead Junction",
    franchise: "StarCraft",
    description: "Join the arms race of Warhead Junction, build up your stockpile, and rain hell on your enemies!",
    objectives: [
      { title: "Warhead Deployment", description: "Multiple Warheads spawn periodically across the battleground.", image: "warhead-junction-1.jpg" },
      { title: "Collect Warheads", description: "Pick up a Warhead to activate your Nuke. Use it or you will drop it when you die!", image: "warhead-junction-2.jpg" },
      { title: "Call Down the Thunder", description: "Launch Nukes to devastate the enemy team's fortifications.", image: "warhead-junction-3.jpg" },
    ],
    loop: {
      objective: "Warheads spawn across the map in waves.",
      howToWin: "Pick up a Warhead (5s channel), then fire the Nuke at enemy Structures.",
      reward: "Each Nuke deals 1750 + 70 per minute to non-Heroes, and 30% max Health to Heroes.",
      nextRound: "3:05 after the last Warhead of a wave is picked up, with a 30s warning.",
    },
    modPaths: ["warheadjunction.stormmod", "warheadjunctiondata.stormmod"],
    timers: [
      { label: "First Warheads", galaxyConst: "libMSC2_gv_mMSC2FirstEventDelay_C" },
      { label: "Pickup Channel", galaxyConst: "libMSC2_gv_mMSC2NukeArmingDuration_C" },
      { label: "Warhead Warning", galaxyConst: "libMSC2_gv_mMSC2EventWarningDelayGasCanister_C" },
      { label: "Interrupted Nuke Cooldown", galaxyConst: "libMSC2_gv_mMSC2NukeInterruptDelay_C" },
      { label: "Damage Scaling Interval", galaxyConst: "libMSC2_gv_mMSC2NukeDamageScalingDelay_C" },
    ],
    summons: [],
    effects: [
      { label: "Nuke", startId: "NukeImpactSearchArea" },
    ],
    structures: [
      {
        label: "Launch Warhead",
        startId: "MapMechanicKingsCoreNukeOuterImpactHeroDamage",
        period: { id: "WarheadCoreNukeAbility", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [{ label: "Radius", id: "NukeImpactSearchArea", field: "Radius" }],
      },
    ],
    mechanics: [
      {
        title: "Arming and interrupts",
        rows: [
          ["Pickup", "5s channel"],
          ["After pickup", "Nuke locked for 5s"],
          ["CC during launch", "5s cooldown"],
        ],
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "NukeCCedCooldownModifyUnit",
          contextLines: 10,
        },
      },
      {
        title: "Damage",
        intro: "Nukes deal flat damage to Structures and minions. Heroes take 30% of their max Health instead.",
        rows: [
          ["Non-Heroes", "+70 per minute since gates open, set at pickup, no cap"],
          ["Forts, Keeps, Core", "×1.25, plus a burn of 120 per tick, +4.8 per scaling step"],
          ["Ground burn", "250 per tick to non-Heroes, 2.5% max Health per tick to Heroes"],
        ],
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "NukeDamageScalingOnPickup",
          contextLines: 10,
        },
      },
      {
        title: "Warhead waves",
        intro: "Die with a Nuke and you drop it for either team. Dropped Warheads don't expire.",
        rows: [
          ["Most waves", "2 Warheads in 2 different lanes. The empty lane never repeats twice in a row."],
          ["Waves 1 and 4", "2 Warheads in one lane, plus middle Warheads in other lanes. Usually 3 total."],
          ["Next wave", "3:05 after the last Warhead is picked up, with a 30s warning"],
        ],
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "void libMSC2_gf_MMSC2SpawnNukeCanisters",
          contextLines: 40,
        },
      },
      {
        title: "The Core",
        intro: "The Core launches its own Warhead at the closest enemy Hero in its attack range. The blast only damages Heroes.",
        rows: [
          ["Basic Attack", "220 damage every 1s at 8 range"],
          ["Launch Warhead", "1.5s channel. The Warhead lands 4s later."],
        ],
      },
    ],
  },
  {
    slug: "alterac-pass",
    name: "Alterac Pass",
    franchise: "Warcraft",
    description: "Capture Prison Camps and unleash Cavalry to destroy the enemy General.",
    objectives: [
      { title: "Prison Camps", description: "Capture the enemy Prison Camp to summon your Cavalry. Camps can be retaken by Heroes and Minions, so guard them well!", image: "alterac-pass-1.jpg" },
      { title: "Cavalry", description: "Cavalry soldiers charge down each lane when summoned granting increased damage and movement speed to nearby Allied Heroes.", image: "alterac-pass-2.jpg" },
      { title: "Generals", description: "Each team’s Core has been replaced by a General who fights against attacking enemies. Destroying a Keep reduces the General’s Armor.", image: "alterac-pass-3.jpg" },
    ],
    loop: {
      objective: "Capture the enemy Prison Camp with a 3s channel.",
      howToWin: "Hold the camp until your breakout timer runs out. The first team to finish frees its Cavalry.",
      reward: "One Cavalry per lane, 15s later. They push toward the enemy General, which loses Armor for every lane you clear.",
      nextRound: "Random 110-150s, minus 2s per minute of game time (max 60s less).",
    },
    modPaths: ["alteracpass.stormmod"],
    timers: [
      { label: "Capture Time (Round 1)", galaxyConst: "libMMAP_gv_captureFlagVictoryTimeGoalStart_C" },
      { label: "Capture Time Increment", galaxyConst: "libMMAP_gv_captureFlagVictoryTimeGoalTimeIncrement_C" },
      { label: "Capture Time (Max)", galaxyConst: "libMMAP_gv_captureFlagVictoryTimeGoalMax_C" },
      { label: "Hero Channel", galaxyConst: "libMMAP_gv_heroTimeToCap_C" },
      { label: "Guard Retake Channel", galaxyConst: "libMMAP_gv_minionTimeToCap_C" },
      { label: "Defender Respawn", galaxyConst: "libMMAP_gv_defenderRespawnTime_C" },
      { label: "Prison Camp Respawn", galaxyConst: "libMMAP_gv_eventRespawnDurationMin_C", note: "110-150s, -2s per minute of game time" },
    ],
    summons: [
      {
        label: "Cavalry",
        variants: [
          {
            unitId: "AllianceCavalry",
            label: "Alliance",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/alteracpass.stormmod/base.stormdata/gamedata/cavalry.xml",
          },
          {
            unitId: "HordeCavalry",
            label: "Horde",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/alteracpass.stormmod/base.stormdata/gamedata/cavalry.xml",
          },
        ],
      },
    ],
    structures: [
      {
        label: "Core General",
        variants: [
          {
            unitId: "VanndarStormpike",
            label: "Core General",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/alteracpass.stormmod/base.stormdata/gamedata/coregeneraldata.xml",
            abilityText: {
              AlteracBossWhirlwind: "Channels for {Behavior:AlteracBossWhirlwindChannel.Duration}s. Deals {Effect:AlteracBossWhirlwindDamage.Amount} damage every {Behavior:AlteracBossWhirlwindChannel.Period}s to enemies within {Effect:AlteracBossWhirlwindSearchArea.Radius} range. Double damage to minions, mercs, summons and Structures. {Abil:AlteracBossWhirlwind.Cooldown@TimeUse}s cooldown.",
              AlteracBossCharge: "Dashes to an enemy within {Abil:AlteracBossCharge.Range} range and deals {Effect:AlteracBossChargeDamage.Amount} damage. Double damage to minions, mercs, summons and Structures. {Abil:AlteracBossCharge.Cooldown@TimeUse}s cooldown.",
            },
            affixes: [
              {
                behaviorId: "WarchiefAlive",
                name: "Town Armor",
                text: "+{Behavior:WarchiefAlive.ArmorModification@AllArmorBonus} Armor for each lane that still has a living town. All {Behavior:WarchiefAlive.MaxStackCount} lanes count at the start.",
              },
            ],
          },
        ],
      },
    ],
    mechanics: [
      {
        title: "Prison Camp capture",
        intro: "Channel the enemy camp to start your breakout, then keep the enemy off it until the timer runs out. They stop it by channeling the camp back.",
        rows: [
          ["Hero channel", "3s"],
          ["Breakout timer", "25s, +10 per round, max 55"],
          ["Guards retake", "10s channel"],
        ],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "lv_victoryProgress -= libMMAP_gv_captureFlagCheckPeriod_C",
          contextLines: 10,
        },
      },
      {
        title: "Guards",
        rows: [
          ["Per camp", "1 in round 1, +1 per round, max 4"],
          ["Respawn", "5s"],
        ],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "captureFlagVictoryTimeGoal < libMMAP_gv_captureFlagVictoryTimeGoalMax_C",
          contextLines: 8,
        },
      },
      {
        title: "Cavalry",
        rows: [
          ["Count", "3, one per lane"],
          ["Delay", "15s after the breakout"],
          ["Aura", "Allied Heroes within 6.75: +10% damage, +30% Movement Speed"],
          ["Minions", "Nearby allied minions move faster"],
        ],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "libMMAP_gv_aVMechanics[lp_team].lv_cavalryUnitType",
          contextLines: 10,
        },
      },
      {
        title: "The General",
        intro: "The Core is a General that fights back. It gets +20 Armor for each lane that still has a living town. When the last town in a lane falls (usually the Keep), it loses that 20.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "UnitBehaviorRemove(libGame_gv_teams[lv_victimTeam].lv_core, \"WarchiefAlive\", 1);",
          contextLines: 4,
        },
      },
    ],
  },
  {
    slug: "dragon-shire",
    name: "Dragon Shire",
    franchise: "Nexus",
    description: "He who controls the shrines controls the dragon; he who controls the dragon punts the other team’s puny heroes.",
    objectives: [
      { title: "Control the Shrines", description: "There are two Shrines your team needs to control to activate the Dragon Knight's statue!", image: "dragon-shire-1.jpg" },
      { title: "Free the Dragon Knight", description: "While activated, bring a Hero to the statue to free him from his prison!", image: "dragon-shire-2.jpg" },
      { title: "Devastate Enemy Forts", description: "Use the Dragon's immense power to level enemy Forts!", image: "dragon-shire-3.jpg" },
    ],
    loop: {
      objective: "Hold the Sun Shrine (top) and Moon Shrine (bottom).",
      howToWin: "Channel the Dragon Altar for 3s while your team holds both.",
      reward: "The Dragon Knight, for 55s + 1s per full 30s of game time.",
      nextRound: "Shrines return 90s after the Dragon Knight ends.",
    },
    modPaths: ["dragonshire.stormmod"],
    timers: [
      { label: "Shrine Activation Warning", galaxyConst: "libMapM_gv_mMGardensDragonWarningTime_C" },
      { label: "Shrines Activate", galaxyConst: "libMapM_gv_mMGardensDragonDragonTowerStartTime_C" },
      { label: "Shrine Respawn", galaxyConst: "libMapM_gv_mMGardensDragonDragonTowerRespawnTime_C" },
      { label: "Dragon Knight Duration", galaxyConst: "libMapM_gv_mMGardensDragonDragonKnightStartingTime_C" },
    ],
    summons: [
      {
        label: "Dragon Knight",
        variants: [
          {
            unitId: "VehicleDragon",
            label: "Dragon Knight",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml",
          },
        ],
      },
    ],
    structures: [
      {
        label: "Petrify",
        startId: "DragonShireCorePetrify",
        period: { id: "DragonShireCorePetrify", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [{ label: "Range", id: "DragonShireCorePetrifyInitialSearchRandom", field: "Radius" }],
      },
    ],
    mechanics: [
      {
        title: "Holding both Shrines",
        intro: "Shrines don't decay, so you only lose one if the enemy takes it. Taking a Shrine back during the channel locks the Altar again.",
        rows: [
          ["Capture", "4s"],
          ["Altar channel", "3s"],
          ["Channel cancels on", "Damage taken, or losing a Shrine"],
        ],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "lv_chaosTowersOwned == libMapM_gv_mMGardensDragonDragonTowerObeliskCount_C",
          contextLines: 10,
        },
      },
      {
        title: "Dragon Knight",
        intro: "One Hero controls the Dragon Knight. It is permanently Unstoppable. Its Basic Attack and Flame Breath deal double damage to minions, mercs and Structures, and it takes 60% less damage from defensive Structures.",
        rows: [
          ["Duration", "55s + 1s per full 30s of game time, e.g. 75s at 10:00 and 76s at 10:30"],
          ["Flame Breath", "60° cone out to 10 range for 85 damage. The ground then burns for 10 damage every 0.25s for 4s (160 total). 6s cooldown."],
          ["Savage Charge", "Targets an enemy Hero within 7 range. After 0.625s it charges, deals 450 damage and knocks the Hero far back. Can't target minions, summons or Structures. 10s cooldown."],
          ["Death", "Knocks back enemies within 8 range"],
        ],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "IntToFixed((FixedToInt(libMapM_gv_mMGardensDragonDragonKnightStartingTime_C)+2*FixedToInt(TimerGetElapsed(libGame_gv_gameTimer))/60))",
          contextLines: 8,
        },
      },
    ],
  },
  {
    slug: "hanamura-temple",
    name: "Hanamura Temple",
    franchise: "Overwatch",
    description: "On the temple’s grounds, escort the payload to its destination and bombard your enemy!",
    objectives: [
      { title: "Single Payload", description: "At regular intervals, a payload spawns at the center of the battleground that can be contested by both teams.", image: "hanamura-temple-1.jpg" },
      { title: "Escort Payload", description: "Stand next to the payload and move it to its destination. Prevent the enemy from trying to do the same.", image: "hanamura-temple-2.jpg" },
      { title: "Bombard your Enemy", description: "Once a team escorts the payload to its destination, it will fire upon the enemy’s forts!", image: "hanamura-temple-3.jpg" },
    ],
    loop: {
      objective: "One payload spawns in the middle. Both teams fight over it.",
      howToWin: "Escort it to your end. Up to 3 allied Heroes near it make it faster.",
      reward: "The payload fires 12 shots at enemy Structures.",
      nextRound: "3:00 after a delivery, with a 30s warning.",
    },
    modPaths: ["hanamura.stormmod", "hanamuradata.stormmod"],
    campNames: { SiegeCamp1: "Turret", BruiserCamp3: "Vision" },
    timers: [
      { label: "Payload Cooldown", galaxyConst: "libMHmu_gv_mapMechanic_CooldownTimer_Duration", note: "from gates open or the last delivery; includes the 30s warning" },
    ],
    summons: [
      {
        label: "Payload",
        variants: [
          { unitId: "Payload_Neutral", label: "Payload", unitXmlRelPath: "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/gamedata/payload.xml" },
        ],
      },
    ],
    effects: [
      {
        label: "Payload shot",
        startId: "Payload_AttackMissile",
        xmlRelPath: "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/gamedata/payload.xml",
        rows: [{ label: "Shots", galaxyConst: "libMHmu_gv_payloadShotCount_C" }],
      },
    ],
    structures: [
      {
        label: "Barrage",
        startId: "HanamuraCoreBarrageLaunchPersistent",
        xmlRelPath: "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/gamedata/henchmen.xml",
        period: { id: "HanamuraCoreBarrage", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [{ label: "Missiles", id: "HanamuraCoreBarrageDummyPersistent", field: "PeriodCount" }],
        code: { galaxyFile: MHMU, fn: "libMHmu_gt_HanamuraCoreBarrageProc_Func" },
      },
    ],
    mechanics: [
      {
        title: "Payload escort",
        intro: "Up to 3 allied Heroes near the payload make it move faster. A 4th adds nothing. With no Heroes near it, it stops. The payload can't be attacked.",
        rows: [
          ["1 Hero within 8 range", "2.25 Movement Speed"],
          ["2 Heroes", "2.75"],
          ["3 Heroes", "3.25"],
        ],
        codeBlockSpec: {
          galaxyFile: NPLD,
          matchPattern: "Payload_AllyMonitor_1",
          contextLines: 12,
        },
      },
      {
        title: "Contested payload",
        intro: "With Heroes from both teams near it, the payload stops and nobody makes progress.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: NPLD,
          matchPattern: "Payload_ContestedMonitor_Enabled_Func",
          contextLines: 10,
        },
      },
      {
        title: "Delivery: 12 shots",
        rows: [
          ["Damage", "Hits one Structure. 1732 against the Core. No splash."],
          ["Firing rhythm", "Volleys of 3 shots, 0.75s apart, then a 2s pause. Each shot lands 1.5s after launch."],
          ["Town", "One enemy town pair, then the other. It hits the town with more Structure Health. Ties pick at random."],
          ["In a town", "Towers, then gates, then Healing Fountains, then the Fort or Keep. Walls are never targeted."],
          ["Core", "Only when nothing else is left"],
          ["Regen Globe", "Allied Heroes within 12 range"],
        ],
        codeBlockSpec: {
          galaxyFile: MHMU,
          matchPattern: "libMHmu_gf_MakePayloadAttack",
          contextLines: 12,
        },
      },
      {
        title: "Routes",
        intro: "Only one team has progress at a time. If the enemy pushed first, you roll it back to the middle along their route before it starts toward your end.",
        rows: [
          ["Routes", "3 per team. Only the delivering team moves to its next route."],
          ["After a delivery", "Progress resets for both teams"],
        ],
        codeBlockSpec: {
          galaxyFile: NPLD,
          matchPattern: "void libNPLD_gf_Payload_MoveToTeamDestination",
          contextLines: 40,
        },
      },
      {
        title: "Recon camps and Core barrage",
        rows: [
          ["Recon camp", "Vision around it. Respawns on your side."],
          ["Core barrage", "Random spots within 10 range"],
          ["Per shell", "70% slow for 1.25s"],
        ],
        codeBlockSpec: {
          galaxyFile: MHMU,
          matchPattern: "UnitCreate(1, \"ReconCampVisionUnit\"",
          contextLines: 8,
        },
      },
    ],
  },
  {
    slug: "braxis-holdout",
    name: "Braxis Holdout",
    franchise: "StarCraft",
    description: "Capture the beacons and watch what happens when a flood of weaponized Zerg ravages the battlefield.",
    objectives: [
      { title: "Capture the Beacons", description: "Periodically two beacons will activate. Capture both to fill your Holding Cell with Zerg.", image: "braxis-holdout-1.jpg" },
      { title: "Fill Holding Cells", description: "Once either Holding Cell fills, both open and unleash waves of Zerg at each team\u2019s base.", image: "braxis-holdout-2.jpg" },
      { title: "Zerg Rush", description: "Hold out against the enemy\u2019s Zerg while helping yours. The Zerg will attack Heroes, so engage cautiously.", image: "braxis-holdout-3.jpg" },
    ],
    loop: {
      objective: "Two beacons activate. Hold both to charge your Holding Cell.",
      howToWin: "Charge your cell to 100% first. Then both cells open.",
      reward: "Each team gets a Zerg wave sized by its charge.",
      nextRound: "2:10 after the last Zerg wave dies.",
    },
    modPaths: ["braxisholdout.stormmod", "braxisholdoutdata.stormmod"],
    campAbilityText: {
      TerranArchangelBulletstorm: "Unleash a hail of bullets in a line in front of the caster, dealing {Effect:TerranArchangelDefenderBulletstormImpactDamage.Amount} damage over {Persistent:TerranArchangelDefenderBulletstormCreateDamagePersistent}s.",
    },
    timers: [
      { label: "First Beacons", seconds: 90, note: "a 1:00 timer plus the 30-second warning" },
      { label: "Beacon Cycle", galaxyConst: "libSCHO_gv_mMHO_AttackEventDuration_C", note: "starts when the previous Zerg wave dies; the warning follows" },
      { label: "Beacon Warning", galaxyConst: "libSCHO_gv_mMHO_AttackEventWarningDuration_C" },
      { label: "Beacon Capture", galaxyConst: "libSCHO_gv_mMHO_CapturePointCaptureTime_C", note: "doubled against a beacon the enemy holds" },
      { label: "Drop Pod Cooldown", galaxyConst: "libSCHO_gv_zergDropPodCooldownTime_C", note: "per team" },
      { label: "Regeneration Globes", galaxyConst: "libSCHO_gv_mMHO_RegenGlobeCoolupTime_C" },
      { label: "First Boss Spawn", seconds: 300 },
      { label: "Boss Respawn", seconds: 250 },
    ],
    summons: [
      {
        label: "Zerg Wave",
        modPaths: ["braxisholdoutdata.stormmod"],
        variants: [
          { unitId: "ZergZergling", label: "Zergling", scalingNote: ZERG_RELEASE_SCALING },
          { unitId: "ZergBaneling", label: "Baneling", scalingNote: ZERG_RELEASE_SCALING },
          { unitId: "ZergHydralisk", label: "Hydralisk", scalingNote: ZERG_RELEASE_SCALING },
          { unitId: "ZergGuardian", label: "Guardian", scalingNote: ZERG_RELEASE_SCALING },
          { unitId: "ZergUltralisk", label: "Ultralisk", scalingNote: ZERG_RELEASE_SCALING },
        ],
      },
    ],
    structures: [
      {
        label: "Missile Storm",
        startId: "BraxisCoreMissileStorm",
        period: { id: "BraxisCoreMissileStorm", field: "Cooldown", attr: "TimeUse" },
        xmlRows: [
          { label: "Missiles", id: "BraxisCoreMissileStormTargetPersistent", field: "PeriodCount" },
          { label: "Range", id: "BraxisCoreMissileStorm", field: "Range" },
        ],
      },
    ],
    mechanics: [
      {
        title: "Beacons",
        intro: "Your cell only charges while your team holds both beacons. If each team holds one, neither cell charges.",
        rows: [
          ["Neutral beacon", "3s"],
          ["Enemy beacon", "6s (back through neutral)"],
        ],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "int libSCHO_gf_MMHOGetHiveControlBeaconOwners ()",
          contextLines: 12,
        },
      },
      {
        title: "Holding Cells",
        intro: "Charge stays when you lose the beacons, and both cells open when either hits 100%, so a team at 40% still gets a wave.",
        rows: [
          ["Rate", "2% per 0.75s, 37.5s to 100%"],
        ],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "libSCHO_gv_mMHO_TeamProgress[libGame_gv_teamOrderIndex_C] += libSCHO_gv_mMHO_ControlBeaconProgressIncrement_C",
          contextLines: 10,
        },
      },
      {
        title: "Zerg waves",
        intro: "Every wave has 6 Zerglings and an Ultralisk. The rest of the wave depends on the cell's charge.",
        rows: [
          ["Per charge", "Baneling per 10%, Hydralisk per 24%, Guardian per 30%, Ultralisk per 45% (max 2 extra)"],
          ["Full cell", "6 Zerglings, 10 Banelings, 4 Hydralisks, 3 Guardians, 3 Ultralisks"],
          ["40% cell", "6 Zerglings, 4 Banelings, 1 Hydralisk, 1 Guardian, 1 Ultralisk"],
          ["Drop Pod", "3 Zerglings + 1 Hydralisk near a Guardian or Ultralisk's target, every 13s, no cap"],
        ],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "void libSCHO_gf_MMHOModifySpawnProgressVariables",
          contextLines: 12,
        },
      },
      {
        title: "Wave lanes",
        rows: [
          ["First wave", "Random lane"],
          ["After", "Alternates"],
        ],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "libSCHO_gv_mMHO_AttackLane = (3 - libSCHO_gv_mMHO_AttackLane);",
          contextLines: 6,
        },
      },
      {
        title: "Core missiles",
        rows: [
          ["Target", "One enemy Hero"],
        ],
      },
      {
        title: "Archangel",
        intro: "The captured Archangel pushes a lane. Its gun can't target Heroes, but its Mortar and Bulletstorm hit them. Its Health and ability damage depend on the game time when it spawns.",
        rows: [
          ["Spawn", "5:00"],
          ["Respawn", "250s after capture"],
          ["Lane", "Enemy lane with a living Fort first, then most Structure Health. Keep towns if both Forts are gone. Ties pick at random."],
          ["Basic Attack", "25 damage every 0.0625s at 4 range. Double damage to minions and mercs. Can't target Heroes."],
          ["Mortar", "Every 3s at one enemy between 3.5 and 9 range, never Structures. About 1s later, 250 damage in 1.5 range. Double damage to minions and mercs."],
          ["Bulletstorm", "Fired at a Structure within 9 range. Bullets hit a line 4.5 wide and 16 long, Heroes included: 65 damage every 0.125s for 2.5s. 12s cooldown."],
        ],
      },
      {
        title: "Zerg units",
        intro: "Zerg Health and damage scale with game time. Guardians and Ultralisks are Unstoppable.",
        rows: [
          ["Zergling", "10 damage every 0.33s in melee range. Half damage to Heroes."],
          ["Baneling", "Runs at minions and Structures, not Heroes, and explodes for 200 damage in 3 range. Heroes in the blast take 300."],
          ["Hydralisk", "70 damage every 1s at 6 range. Takes 50% more damage from Forts and Keeps."],
          ["Guardian", "90 damage every 2s at 10 range."],
          ["Ultralisk", "100 damage every 1.5s in melee range. Other enemies within 1.5 range of the target take 50."],
        ],
      },
    ],
  },
];
