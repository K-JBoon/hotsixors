interface TimerChainStep {
  file: string;
  fn: string;
  /** Last line of the step, by substring. Omit for the whole function. */
  until?: string;
}

interface TimerConfig {
  label: string;
  /** Galaxy header constant name. Omit when using `seconds` directly. */
  galaxyConst?: string;
  /** Hardcoded seconds value used when the galaxy value is not a const. */
  seconds?: number;
  /** Galaxy constants or chain-file variables summed into the value, plus the `chain` delays. */
  sum?: string[];
  /** Script steps whose literal delays add to `sum` and `maxSum`. */
  chain?: TimerChainStep[];
  /** Variable whose value widens the value to a `-spread` to `+spread` range. */
  spread?: string;
  /** Upper bound in seconds; `seconds` is the lower bound. */
  max?: number;
  /** Galaxy constants summed into the upper bound, plus the `chain` delays. */
  maxSum?: string[];
  /** Optional annotation shown below the label. */
  note?: string;
  /** Other constants the value or note derives from. */
  consts?: string[];
  codeBlockSpec?: MechanicCodeBlockSpec;
}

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
  /** Extra details lines keyed by button face. */
  abilityNotes?: Record<string, string[]>;
  /** Behaviors the map script adds; their weapons count as the unit's. */
  scriptBehaviors?: string[];
  /** Vehicle unit this unit rides in. The row shows only its abilities, with the vehicle's image. */
  seat?: string;
}

export interface AffixConfig {
  behaviorId: string;
  /** Used when the behavior has no button name. */
  name?: string;
  /** Row text. `{Effect:Id.Tag}` or `{Effect:Id.Tag@Attr}` reads a catalog value (Effect, Behavior, Validator). */
  text: string;
  codeBlockSpec?: MechanicCodeBlockSpec;
}

export interface CoreConfig {
  /** Entry in the Core unit's AbilArray, or the CBehavior that casts for Cores without one. */
  abilId: string;
  /** stormmod dirs relative to battlegroundmapmods/ that contain the unit. */
  modPaths?: string[];
  /** XML path relative to GAMEDATA_DIR root; overrides the mod path lookup. */
  unitXmlRelPath?: string;
  /** Card stats read from catalog fields; override derived values. `null` clears one. */
  stats?: Partial<Record<"cooldown" | "range" | "radius" | "missileSpeed", CatalogFieldConfig | null>>;
  /** Details lines; replace the derived ones. Same placeholders as `AffixConfig.text`. */
  notes?: string[];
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

export interface CatalogFieldConfig {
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
  note?: string;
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

export interface MechanicCodeBlockSpec {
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
  /** CEffectCreatePersistent of a map channel; adds time and interrupt rows. */
  channel?: string;
  codeBlockSpec?: MechanicCodeBlockSpec;
}

interface LoopConfig {
  intro: string;
  /** Shown under the Mercenary camps header. */
  camps: string;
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
  /** Map intro shown at the top of the page. */
  loop: LoopConfig;
  /** .stormmod dirs relative to battlegroundmapmods/ to scan. */
  modPaths: string[];
  timers: TimerConfig[];
  summons: SummonConfig[];
  effects?: EffectCardConfig[];
  /** The Core's map ability. */
  core?: CoreConfig;
  /** Core section lede for a Core that differs from the Structures page. Same placeholders as `AffixConfig.text`, plus `{Unit:Id.Field}`. */
  coreLede?: string;
  /** Shown next to the Minute slider. */
  timeNote?: string;
  /** Units shown in the Core section. */
  structures?: SummonConfig[];
  /** Capture rewards of camps that send no laner, keyed by camp type. */
  campRewards?: Record<string, EffectCardConfig>;
  /** Camp titles that differ from the default for their camp type. */
  campNames?: Record<string, string>;
  /** Ability text for camp units, keyed by button face. `{Persistent:Id}` prints PeriodCount × period. */
  campAbilityText?: Record<string, string>;
  mechanics: MechanicSpec[];
}

const CAMPS_STAY = "Merc camps stay up during the objective.";
const CAMPS_GONE = "Merc camps disappear during the objective and come back after it ends. A camp in combat disappears after its defenders leash.";

const BOE = "heroesmapmods/battlegroundmapmods/battlefieldofeternity.stormmod/base.stormdata/libmlbd.galaxy";
const BBAY = "heroesmapmods/battlegroundmapmods/blackheartsbay.stormmod/base.stormdata/libbbay.galaxy";
const MLBD = "heroesmapmods/battlegroundmapmods/battlefieldofeternity.stormmod/base.stormdata/libmlbd.galaxy";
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

const IMMORTAL_WARNING: TimerChainStep[] = [{ file: MLBD, fn: "auto_libMLBD_gf_MMBOEDuelWarningStart_TriggerFunc", until: "WaitForTimer" }];
const TRIBUTE_SPAWN: TimerChainStep = { file: MAPM, fn: "libMapM_gt_MMRavenSpawnTribute_Func", until: "TimerStart(libMapM_gv_mMRavenTributeSpawnTimer" };

const TURRET_ITEM: EffectCardConfig = {
  label: "Turret item. Any Hero picks it up and places it",
  startId: "OverwatchTurretWeaponPlayerTargetsElse",
  modPaths: ["overwatchdata.stormmod"],
  xmlRows: [
    { label: "Place range", id: "MapMechanicAbilityTarget", field: "Range" },
    { label: "Duration (s)", id: "TurretPlayerTurretTimedLife", field: "Duration", tag: "CBehavior" },
    { label: "Health", id: "OverwatchTurretPlayer", field: "LifeMax", tag: "CUnit" },
    { label: "Range", id: "OverwatchTurretWeaponPlayerTargetsElse", field: "Range" },
    { label: "Mechanic repair below 80% Health (% per second)", id: "OverwatchMechanicRepairHeal", field: "RechargeVitalFraction", scale: 100 },
  ],
};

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
      intro: "On Battlefield of Eternity, the angel Ilarian and the demon Beleth fight in the middle of the map, between the two lanes. Each team sides with one of them.\n\nWhen the Immortals spawn, both teams try to kill the enemy Immortal first. The one left standing pushes a lane, with its leftover Health as a Shield.",
      camps: CAMPS_GONE,
    },
    modPaths: ["battlefieldofeternity.stormmod", "heavenhell.stormmod"],
    timers: [
      { label: "Immortals", sum: ["libMLBD_gv_mMBossDuelInitialDelay_C"], chain: IMMORTAL_WARNING, consts: ["libMLBD_gv_mMBossDuelWarningDelayLong_C"], note: "Warning at 2:30" },
      { label: "Next Immortals", sum: ["libMLBD_gv_mMBossDuelEventCooldown_C"], chain: [{ file: MLBD, fn: "libMLBD_gt_MMBOEBossLaningKilled_Func", until: "TimerStart(libMLBD_gv_mMBOEEventCooldownTimer" }, ...IMMORTAL_WARNING], consts: ["libMLBD_gv_mMBossDuelWarningDelayLong_C"], note: "After the pushing Immortal dies. Warning 29s before" },
      { label: "Immortal push", galaxyConst: "libMLBD_gv_mMBossDuelLaningPrepDelay_C", note: "After the winning Immortal appears in the middle" },
    ],
    summons: [
      {
        label: "Immortal",
        modPaths: ["battlefieldofeternity.stormmod"],
        variants: [
          {
            unitId: "BossDuelLanerHeaven",
            label: "Laner",
            abilityNotes: {
              AngelicExplosions: [
                "Marks up to 3 spots 6 to 8.5 range away, Heroes first",
                "Each spot explodes after {Effect:AngelicExplosionsCreatePersistent.ExpireDelay}s: {Effect:AngelicExplosionsLanerDamage.Amount} damage in {Effect:AngelicExplosionsSearchArea.Radius} range and a {Behavior:AngelicExplosionsStun.Duration}s stun",
                "Waits at least {Effect:AngelicExplosionsAdjustCooldownModifyUnit.Cost@CooldownTimeUse}s after Angelic Cleave",
                "11× damage to minions and mercs, 3× to Structures, +50% to summons",
              ],
              AngelicCleave: [
                "Cast when a Hero is within {Validator:LanerBossCleaveProximityHeroCheck.Radius} range, or 3 or more enemies are",
                "Hits 1.5s after the cast, with a knockback and a {Behavior:AngelicCleaveStun.Duration}s stun",
                "Waits at least {Effect:AngelicCleaveAdjustCooldownModifyUnit.Cost@CooldownTimeUse}s after Angelic Explosions",
                "11× damage to minions and mercs, 3× to Structures, +50% to summons",
              ],
            },
          },
          {
            unitId: "BossDuelBossHeaven",
            label: "Objective",
            abilityNotes: {
              AngelicExplosions: [
                "Cast when an enemy is within {Validator:JungleBossExplosionProximityCheck.Radius} range",
                "Marks up to 5 spots 6 to 8.5 range away: Heroes first, then summons, then minions and mercs. Skips units closer than 6 range. Leftover spots land at random points 6 to 8.5 range away.",
                "Each spot explodes after {Effect:AngelicExplosionsCreatePersistent.ExpireDelay}s: {Effect:AngelicExplosionsJungleDamage.Amount} damage in {Effect:AngelicExplosionsSearchArea.Radius} range and a {Behavior:AngelicExplosionsStun.Duration}s stun",
                "A second volley follows 4s later",
                "Waits at least {Effect:AngelicExplosionsAdjustCooldownModifyUnit.Cost@CooldownTimeUse}s after Angelic Cleave",
                "11× damage to minions and mercs, 3× to Structures, +50% to summons",
              ],
              AngelicCleave: [
                "Cast when an enemy is within {Validator:JungleBossCleaveProximityCheck.Radius} range",
                "Hits 1.5s after the cast, with a knockback and a {Behavior:AngelicCleaveStun.Duration}s stun",
                "Waits at least {Effect:AngelicCleaveAdjustCooldownModifyUnit.Cost@CooldownTimeUse}s after Angelic Explosions",
                "11× damage to minions and mercs, 3× to Structures, +50% to summons",
              ],
            },
          },
        ],
      },
    ],
    core: {
      abilId: "DiabloCoreFrozen",
      stats: {
        cooldown: { id: "DiabloCoreFrozenCooldown", field: "Duration" },
        range: { id: "DiabloCoreEnemyHeroesNearby", field: "Radius" },
        radius: { id: "DiabloCoreFrozenSearchArea", field: "Radius" },
      },
      notes: [
        "Cast while an enemy Hero is in range",
        "{Effect:DiabloCoreFrozenInitialPersistent.PeriodCount} blasts land in a ring around the Core, then {Effect:DiabloCoreFrozenSecondPersistent.PeriodCount} more 2.375s later",
        "Each blast hits {Effect:DiabloCoreFrozenDelayPersistent.ExpireDelay}s after it appears",
        "Heroes hit take {Effect:DiabloCoreFrozenDamage.VitalFractionMax%}% of their max Health and are Rooted for {Behavior:DiabloCoreFrozenRoot.Duration}s",
      ],
    },
    mechanics: [
      {
        title: "The duel",
        intro: "The angel Ilarian fights for the team with the Heaven base. The demon Beleth fights for the team with the Hell base. They fight in a small arena in the middle. When one drops to 50% Health, both stop, become untargetable and fly to new spots. The fight starts again 11s later. The first duel starts south and north, then moves east and west. In later duels both sets of spots are random, but the second set is never the same as the first. The winning team gets 2 Regen Globes in the middle.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: BOE,
          matchPattern: "libMLBD_gv_mMBOEEventWinningTeam = libGame_gf_TeamNumberOfPlayer(UnitGetOwner(lv_winningUnit))",
          contextLines: 10,
        },
      },
      {
        title: "Leftover Health becomes a Shield",
        intro: "The pushing Immortal has full Health and a Shield. The Shield is the winner's Health % at the end of the duel, times the pusher's max Health. A winner at 60% Health gives a Shield of 60% of the pusher's max Health.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: BOE,
          matchPattern: "c_unitPropShieldsMax, lv_shieldMax",
          contextLines: 4,
        },
      },
      {
        title: "Duel XP",
        intro: "Both teams get the same total duel XP. The losing team gets it in two parts.",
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
        intro: "An Immortal can't die in the duel. At 0 Health it falls and the other Immortal wins. Both Immortals fight each other and the enemy Heroes near them. Only enemy Heroes damage an Immortal. Their ability damage grows with game time.",
        rows: [],
      },
      {
        title: "Immortal (pushing)",
        intro: "The pushing Immortal's Basic Attack only hits Structures, for 900 damage. Its abilities hit Heroes. While it has a Shield it attacks from range, and each attack drains 2% of its max Shield. When the Shield is gone it walks up and attacks in melee.",
        rows: [],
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
      intro: "On Blackheart's Bay, the ghost pirate Blackheart fires his cannons at whichever team pays him. Doubloons come from chests, skeleton camps, merc camps and enemy Heroes.\n\nIf you die, you drop half your doubloons and anyone can pick them up. Each bombardment costs a bit more than the last.",
      camps: CAMPS_STAY,
    },
    modPaths: ["blackheartsbay.stormmod"],
    timers: [
      { label: "First chest", galaxyConst: "libBBAY_gv_mMBBCannonballsTreasureChestFirstTimerDur_C" },
      { label: "Next chests", galaxyConst: "libBBAY_gv_mMBBCannonballsTreasureChestTimerMid_C2", note: "After the last chest of a round breaks. Paused while Blackheart fires" },
    ],
    summons: [],
    core: {
      abilId: "BlackheartsCoreBombardment",
      stats: { cooldown: { id: "BlackheartsCoreBombard", field: "Period", tag: "CBehavior" }, missileSpeed: null },
      notes: [
        "Every {Behavior:BlackheartsCoreBombard.Period}s, fires at up to {Effect:BlackheartsCoreBombardTargetSearch.MaxCount} random enemy Heroes in range",
        "Hits where the target stood after 1.75s",
        "Heroes hit are Slowed by {Behavior:BlackheartsCoreBombardSlow.UnifiedMoveSpeedFactor%}% for {Behavior:BlackheartsCoreBombardSlow.Duration}s",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Doubloon collection",
        intro: "If you die, you drop half your doubloons (rounded down), and either team can pick them up.",
        rows: [
          ["Chest", "5, some while you hit it, the rest when it breaks"],
          ["Skeleton camp", "2"],
          ["Merc camp", "2, also the boss camp"],
        ],
        codeBlockSpec: {
          galaxyFile: BBAY,
          matchPattern: "libBBAY_gv_mMBBDoubloonsDropped[lv_player] += (lv_count / 2)",
          contextLines: 8,
        },
      },
      {
        title: "Turn-in and cost",
        intro: "A bombardment costs 8 doubloons, +2 after each of your team's bombardments. You can turn in over several trips. The ship takes only what is still needed, and you keep the rest. You can't turn in while the ship fires.",
        rows: [],
        channel: "CaptureMacGuffin",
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
          ["Fort and Keep order", "Forts top, bottom, then middle. Then the Keeps in the same lane order."],
          ["In a Fort or Keep", "Outer Structures, then inner, then the Fort or Keep itself"],
          ["Core", "Only when nothing else is left"],
          ["Length", "About 35 to 40s for all 12 shots"],
          ["After the last shot", "Blackheart goes neutral. If a team already paid for the next bombardment, he fires for them 5s later."],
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
          ["Round 1", "Top"],
          ["Round 2", "Top and middle"],
          ["Round 3", "Top and bottom"],
          ["Round 4", "Middle and bottom"],
          ["Round 5+", "All 3 lanes"],
        ],
        codeBlockSpec: {
          galaxyFile: BBAY,
          matchPattern: "void libBBAY_gf_InitializePatterns ()",
          contextLines: 20,
        },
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
      intro: "On Cursed Hollow, the Raven Lord drops Tributes around the map. Channel a Tribute to collect it for your team.\n\nThe first team to collect three Tributes curses the other team. While the curse lasts, their Towers, Forts and Keeps stop shooting and their lane minions drop to 1 Health.",
      camps: CAMPS_STAY,
    },
    modPaths: ["cursedhollow.stormmod"],
    timers: [
      { label: "First Tribute", sum: ["libMapM_gv_mMRavenStartTime", "libMapM_gv_mMRavenSpawnWarningTimerTime_C"], chain: [{ file: MAPM, fn: "libMapM_gt_MMRavenStartSpawning_Func" }, TRIBUTE_SPAWN], consts: ["libMapM_gv_mMRavenSpawnWarningTimerTime_C"], note: "Spot shown at 0:30. Tribute appears at 2:32" },
      {
        label: "Next Tribute",
        sum: ["libMapM_gv_mMRavenTributeSpawnTime_C"],
        chain: [TRIBUTE_SPAWN],
        spread: "libMapM_gv_mMRavenTributeSpawnTimeVariance",
        note: "After a pickup. Spot shown 15s after. Tribute appears 30s before",
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "mMRavenTributeSpawnTimeVariance * -1",
          contextLines: 8,
        },
      },
      { label: "Curse", galaxyConst: "libMapM_gv_mMRavenCurseDuration_C" },
      { label: "Tribute after Curse", sum: ["libMapM_gv_mMRavenTributePostCurseWaitTime", "libMapM_gv_mMRavenTributeSpawnTime_C"], chain: [TRIBUTE_SPAWN], spread: "libMapM_gv_mMRavenTributeSpawnTimeVariance", note: "After the Curse ends. Spot shown 30s after. Tribute appears 30s before" },
    ],
    summons: [],
    core: {
      abilId: "CursedHollowCoreCurse",
      stats: { range: { id: "CursedHollowCoreCurseInitialSearchRandom", field: "Radius" } },
      notes: [
        "Targets 1 random enemy Hero in range",
        "Hits the target's position after 2s",
        "Damage ignores Armor",
        "Only hits Heroes",
        "Cast while an enemy Hero is in range, normal attack in between",
      ],
    },
    mechanics: [
      {
        title: "Tribute channel",
        rows: [],
        channel: "CaptureMacGuffin",
      },
      {
        title: "Tribute spawns",
        intro: "6 spots in a 2×3 grid. The first Tribute spawns in the middle column, top or bottom. After that a Tribute never uses the same spot twice in a row, 3 in a row never share a row, and no two in a set of 3 share a column.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "point libMapM_gf_MMRavenRandomSpawnPoint ()",
          contextLines: 75,
        },
      },
      {
        title: "Tribute count",
        intro: "After a Curse, only the cursing team's count resets. If your team has 2, you need only 1 more next round. Each Tribute also gives your team 1 Regen Globe.",
        rows: [],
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
      intro: "On Garden of Terror, Queen Nightshade plants Seeds around the map, each one guarded by Shamblers. Kill the Shamblers and channel the Seed to collect it.\n\nThe first team to collect three Seeds gets three Garden Terrors, one in each lane. They push toward the enemy Core and can disable enemy Structures for a while.",
      camps: CAMPS_GONE,
    },
    modPaths: ["gardenofterror.stormmod", "gardenofterrordata.stormmod"],
    timers: [
      { label: "First Seed", sum: ["libGRDN_gv_laningTimeAtGameStart_C", "libGRDN_gv_seedSpawnTime_C"], note: "Warning at 2:00" },
      {
        label: "Next Seed",
        sum: ["libGRDN_gv_delayBetweenSeedsMin_C", "libGRDN_gv_seedSpawnTime_C"],
        maxSum: ["libGRDN_gv_delayBetweenSeedsMax_C", "libGRDN_gv_seedSpawnTime_C"],
        note: "After a pickup. Warning 30s before",
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "fixed libGRDN_gf_RandomCursedPacingSeedSpawnDelay",
          contextLines: 10,
        },
      },
      {
        label: "Seed after Terrors",
        sum: ["libGRDN_gv_delayBetweenSeedsMin_C", "libGRDN_gv_extraDelayAfterEvent_C", "libGRDN_gv_seedSpawnTime_C"],
        maxSum: ["libGRDN_gv_delayBetweenSeedsMax_C", "libGRDN_gv_extraDelayAfterEvent_C", "libGRDN_gv_seedSpawnTime_C"],
        note: "After the last Terror dies. Warning 30s before",
      },
    ],
    summons: [
      {
        label: "Garden Terror",
        variants: [
          {
            unitId: "GardenTerror",
            label: "Garden Terror",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/gardenofterror.stormmod/base.stormdata/gamedata/horrordata.xml",
            abilityNotes: {
              GraveGolemMegaStun: ["Stuns nearby enemies for {Behavior:UnderworldBossStun.Duration}s", "10s cooldown. Ready 8s after the Terror surfaces"],
            },
          },
        ],
      },
    ],
    core: {
      abilId: "GardenCoreLignify",
      stats: { range: { id: "GardenCoreLignifyInitialSearchRandom", field: "Radius" }, missileSpeed: null },
      notes: [
        "Cast while an enemy Hero is in range",
        "Targets 1 random enemy Hero in range",
        "Lands where the target stood after 1.5s",
        "The area pulses {Effect:LignifyDelayPersistent.PeriodCount} times, 1s apart, starting 1s after it lands",
      ],
    },
    mechanics: [
      {
        title: "Collecting Seeds",
        intro: "Shamblers guard each Seed. Kill them or pull them away, then channel the Seed. Taking it kills the Shamblers that are left.",
        rows: [
          ["On pickup", "1 Regen Globe"],
        ],
        channel: "CaptureMacGuffin",
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "libGRDN_gv_seedsCollected[lv_team] >= libGRDN_gv_seedsNeeded_C",
          contextLines: 10,
        },
      },
      {
        title: "Seed spawns",
        intro: "6 spots. The first Seed spawns in one of the 2 bottom corners. The next Seed always spawns on the opposite side of the last one. A Seed never uses a recent spot, and never spawns in the same half, top or bottom, 3 times in a row.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "int libGRDN_gf_GetNextSeedSpawnLocation ()",
          contextLines: 30,
        },
      },
      {
        title: "Seed count",
        intro: "When your team's last Terror dies, your Seed count resets to 0. The other team keeps its Seeds.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "void libGRDN_gf_EndTerrorPhase",
          contextLines: 8,
        },
      },
      {
        title: "Garden Terror lanes",
        intro: "Your team gets 3 Garden Terrors, one per lane. Each Terror burrows to the front of its lane.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: GRDN,
          matchPattern: "void libGRDN_gf_SpawnGardenTerrors",
          contextLines: 12,
        },
      },
      {
        title: "Garden Terror",
        intro: "Use Overgrowth to disable Structures. Every Structure and the Core in its range stop attacking, and the Terror deals triple damage to them. The effect ends when the Overgrowth dies.",
        rows: [
          ["Overgrowth", "Plant within 9 range. Structures and the Core within 9 range stop attacking. 25s cooldown."],
          ["Overgrowth plant", "4600 Health. Loses 4% of max Health per second and lasts up to 25s."],
          ["Basic Attack vs. Structures", "3× damage while Overgrowth is on them"],
          ["Basic Attack splash", "153 damage to non-Hero enemies within 1.75 of the target. Kills minions in one hit."],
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
      intro: "On Haunted Mines, the mines under the map open on a timer. They fill with undead, and each one your team kills drops skulls.\n\nWhen the mines close, both teams get a Grave Golem that pushes a lane. The team with more skulls gets the stronger Golem.",
      camps: CAMPS_STAY,
    },
    modPaths: ["hauntedmines.stormmod"],
    campNames: { SiegeCamp1: "Sapper" },
    coreLede: "The Core has no ability on this map. Its stats are on the Structures page.",
    timeNote: "Grave Golems use the minute their scaling locks, not the current minute",
    timers: [
      { label: "Mines open", sum: ["libMHtM_gv_mMUnderworldStartTime_C", "libMHtM_gv_mMUnderworldPrepDuration_C"], note: "Warning at 2:30" },
      { label: "Lane Golems", galaxyConst: "libMHtM_gv_mMUnderworldSummonedBossDuration_C", note: "After the mines objective ends" },
      { label: "Next mines", sum: ["libMHtM_gv_mMUnderworldEventCooldown_C", "libMHtM_gv_mMUnderworldPrepDuration_C"], chain: [{ file: MHTM, fn: "libMHtM_gt_MMHMSummonedBossDies_Func", until: "TimerStart(libMHtM_gv_mMHM_EventCooldownTimer" }, { file: MHTM, fn: "libMHtM_gt_MMHMEventCooldownTimerExpires_Func" }], note: "After both lane Golems die. Warning 30s before" },
    ],
    summons: [
      {
        label: "Grave Golem",
        variants: [
          {
            unitId: "UnderworldSummonedBoss",
            label: "Lane",
            abilityNotes: {
              GraveGolemBindingRoots: ["Cast at enemy Heroes 4 to 8 range away", "Roots enemies in {Effect:UnderworldBossRootsSearch.Radius} range for {Behavior:UnderworldBossRootsTargetBehavior.Duration}s after {Persistent:UnderworldBossRootsCreatePersistent}s", "{Effect:UnderworldSummonedBossRootsImpactDamage.Amount} damage on hit, then {Effect:UnderworldSummonedBossRootsPeriodicDamage.Amount} per second", "Double damage to minions, mercs and summons"],
              GraveGolemMegaStun: ["Cast when an enemy Hero is within 4.5 range", "Hits 2s after the cast and stuns for {Behavior:UnderworldBossStun.Duration}s", "Double damage to minions, mercs, summons and Structures"],
            },
          },
          {
            unitId: "UnderworldBoss",
            label: "Mines",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml",
            abilityNotes: {
              GraveGolemBindingRoots: ["Cast at a point within {Abil:UnderworldBossRoots.Range} range", "Roots enemies in {Effect:UnderworldBossRootsSearch.Radius} range for {Behavior:UnderworldBossRootsTargetBehavior.Duration}s after {Persistent:UnderworldBossRootsCreatePersistent}s", "{Effect:UnderworldBossRootsImpactDamage.Amount} damage on hit, then {Effect:UnderworldBossRootsPeriodicDamage.Amount} per second", "Double damage to minions, mercs and summons"],
              GraveGolemMegaStun: ["Hits 2s after the cast and stuns for {Behavior:UnderworldBossStun.Duration}s", "Double damage to minions, mercs and summons"],
            },
          },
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
        title: "Mines",
        intro: "The mines open once and stay open for the rest of the game. Channel a ladder to go down into the mines or to come back up.",
        rows: [
          ["Hero sight inside", "-{Behavior:HeroGenericAbnormalPlaneState.SightBonus}, from 12 to 6.5"],
        ],
        channel: "CaptureMacGuffin",
      },
      {
        title: "Undead",
        intro: "8 groups of Risen Miners guard the mines, with the Grave Golem in the middle.",
        rows: [
          ["Groups of 5", "4 groups, 10 skulls each"],
          ["Groups of 4", "4 groups, 8 skulls each"],
          ["Total per round", "110 skulls: 72 from Risen Miners, 38 from the Grave Golem"],
        ],
      },
      {
        title: "Skull collection",
        intro: "Collect skulls in the mines. Your team's Golem scales with your skull count. The objective ends when either team reaches 55 skulls.",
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
        intro: "Each team's Grave Golem pushes its lane. Its Basic Attack only hits Structures. Each skull stack makes it stronger. Past 27 skulls, each skull adds less than 1 stack.",
        rows: [
          ["Skull stacks", "floor(−0.0054n² + 1.2913n) for n skulls, e.g. 51 stacks at 50 skulls, 54 at 55"],
          ["Per stack", "+7% max Health and +7% damage"],
          ["Lane", "Round 1: the left team's Golem goes top, the right team's goes bottom. The lanes swap each round"],
          ["Time scaling", "Locks once both teams have 60 skulls combined and the mines have been open 4:00. Otherwise it locks when the Golems spawn"],
        ],
        codeBlockSpec: {
          galaxyFile: MHTM,
          matchPattern: "-0.0054",
          contextLines: 10,
        },
      },
      {
        title: "Grave Golem (mines)",
        intro: "The Grave Golem in the mines is a neutral boss. It drops 8 skulls each time it falls below 75%, 50% and 25% Health, and 14 when it dies. It drops a Regen Globe at 70% and 30% Health. A globe it skipped drops when it dies.",
        rows: [],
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
      intro: "On Infernal Shrines, one of three Shrines activates each round. Channel it to start the fight, and Guardians spawn around it.\n\nThe first team to kill enough Guardians summons a Punisher in the lane closest to the Shrine. It comes in three types, Arcane, Frozen and Mortar, and it goes after Heroes as well as Structures.",
      camps: CAMPS_STAY,
    },
    modPaths: ["infernalshrines.stormmod", "infernalshrinesdata.stormmod"],
    timers: [
      { label: "First Shrine", sum: ["libMSHE_gv_mMDiabloShrinesShrineTimerDuration_C", "libMSHE_gv_mMDiabloShrineWarningTimerLong_C"], note: "Preview at 0:30, warning at 2:30" },
      { label: "Next Shrine", sum: ["libMSHE_gv_mMDiabloShrinesShrineTimerDuration_C", "libMSHE_gv_mMDiabloShrineWarningTimerLong_C"], note: "After the Punisher dies. Preview after 30s, warning 30s before" },
    ],
    summons: [
      {
        label: "Punisher",
        modPaths: ["infernalshrinesdata.stormmod"],
        variants: [{
          unitId: "MercPunisherLaner",
          label: "Punisher",
          abilityNotes: {
            MercPunisherLanerLeap: ["Leaps to the nearest Hero or Gate in range", "Kills lane minions and summons where it lands", "First use {Abil:MercPunisherLanerLeap.TimeStart}s after spawn"],
            MercPunisherLanerFixate: ["Used after Punish on the nearest Hero within {Effect:MercPunisherLanerFixateScanSearchArea.Radius} range", "{Effect:MercPunisherLanerFixateWeaponDamage.Amount} damage every {Weapon:MercPunisherLanerFixateWeapon.Period}s in {Weapon:MercPunisherLanerFixateWeapon.Range} range, and reveals the target", "{Effect:MercPunisherLanerFixateGateDamage.Amount} damage per hit to Gates", "Then stands still for {Behavior:MercPunisherLanerFixateExhausted.Duration}s"],
          },
          affixes: [
            {
              behaviorId: "DiabloArcane",
              text: "Every {Behavior:DiabloArcane.Period}s, spawns an orb {Effect:DiabloArcanePlacementPersistentClose.PeriodicOffsetArray@X}, {Effect:DiabloArcanePlacementPersistentMid.PeriodicOffsetArray@X} or {Effect:DiabloArcanePlacementPersistentFar.PeriodicOffsetArray@X} range from the Punisher. After {Behavior:DiabloArcaneRandomizeTurnDirection.Duration}s, the orb spins a beam {Effect:DiabloArcaneSearchArea.RectangleHeight} long. The beam deals {Effect:DiabloArcaneDamage.Amount} damage every {Behavior:DiabloArcaneDamage.Period}s, {Effect:DiabloArcaneDamage.AttributeFactor%}% less to Structures. Orbs last {Behavior:DiabloArcaneTimedLife.Duration}s. Only on an Arcane Punisher.",
            },
            {
              behaviorId: "DiabloFrozen",
              text: "Every {Behavior:DiabloFrozen.Period}s, marks each enemy Hero within {Effect:DiabloFrozenInitialSearchArea.Radius} range and {Effect:DiabloFrozenInitialPersistent.PeriodCount} random spots 3 to 7 range from the Punisher. After {Effect:DiabloFrozenDelayPersistent.ExpireDelay}s, each mark deals {Effect:DiabloFrozenDamage.Amount} damage in {Effect:DiabloFrozenSearchArea.Radius} range and roots for {Behavior:DiabloFrozenRoot.Duration}s. Structures other than the Core are disabled for {Behavior:DiabloFrozenBuildingDisable.Duration}s instead. Only on a Frozen Punisher.",
            },
            {
              behaviorId: "DiabloMortar",
              text: "Every {Behavior:DiabloMortar.Period}s, picks up to {Effect:DiabloMortarInitialSearch.AreaArray@MaxCount} enemies within {Effect:DiabloMortarInitialSearch.Radius} range: Heroes first, then Structures, then minions. Fires a shell at each target, then {Effect:DiabloMortarCreatePersistent.PeriodCount} more around it. No shells at targets within {Validator:DiabloMortarMinimumRange.Range} range. Each shell shows a {Effect:DiabloMortarCreateWarningPersistent.ExpireDelay}s warning, then deals {Effect:DiabloMortarDamage.Amount} damage in {Effect:DiabloMortarSearchArea.Radius} range. Only on a Mortar Punisher.",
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
    core: {
      abilId: "DiabloCoreFrozen",
      modPaths: ["heavenhell.stormmod"],
      stats: {
        cooldown: { id: "DiabloCoreFrozenCooldown", field: "Duration" },
        range: { id: "DiabloCoreEnemyHeroesNearby", field: "Radius" },
        radius: { id: "DiabloCoreFrozenSearchArea", field: "Radius" },
      },
      notes: [
        "Cast while an enemy Hero is in range",
        "{Effect:DiabloCoreFrozenInitialPersistent.PeriodCount} blasts land in a ring around the Core, then {Effect:DiabloCoreFrozenSecondPersistent.PeriodCount} more 2.375s later",
        "Each blast hits {Effect:DiabloCoreFrozenDelayPersistent.ExpireDelay}s after it appears",
        "Heroes hit take {Effect:DiabloCoreFrozenDamage.VitalFractionMax%}% of their max Health and are Rooted for {Behavior:DiabloCoreFrozenRoot.Duration}s",
      ],
    },
    mechanics: [
      {
        title: "Shrine and Punisher order",
        intro: "Each round almost always uses a different Shrine and Punisher type than the round before. Each Punisher type appears once before any type repeats.",
        rows: [
          ["Preview", "The minimap shows the next Shrine and its Punisher type 30s after the gates open or the Punisher dies, 2:30 before it activates"],
          ["Color", "The Shrine takes its Punisher's color when it activates"],
          ["Rerolls", "Up to 15 tries for a new Shrine and type. After that a repeat can stay"],
        ],
        codeBlockSpec: {
          galaxyFile: MSHE,
          matchPattern: "libMSHE_gv_mMISLastShrine",
          contextLines: 12,
        },
      },
      {
        title: "Guardians",
        intro: "Channel the Shrine to start the objective. Then kill Guardians. The first team to 40 kills wins the objective.",
        rows: [
          ["Guardians up at once", "10"],
          ["Spawn", "One every 0.15s until 10 are up"],
          ["Refill", "Every 5s"],
          ["Reward", "Punisher + 2 Regen Globes"],
        ],
        codeBlockSpec: {
          galaxyFile: MSHE,
          matchPattern: "libMSHE_gv_mMDiabloShrineRefreshMonster_C, false",
          contextLines: 10,
        },
      },
      {
        title: "Punisher",
        intro: "The Punisher pushes the lane closest to its Shrine. Its Basic Attack does not hit Heroes. Punish leaps to the nearest Hero or Gate. After Punish it chases one Hero for up to 4s, then returns to its lane.",
        rows: [
          ["Basic Attack", "320 damage to minions, mercs, summons and Structures. Each hit kills lane minions and summons within 1 range of the target."],
        ],
        codeBlockSpec: {
          galaxyFile: MSHE,
          matchPattern: "libMSHE_gv_mMDiabloShrinesPunisherPushLane = AILaneWaypointGetClosestLane",
          contextLines: 8,
        },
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
      intro: "On Sky Temple, one or two Temples activate each round. Stand in a Temple to capture it, and it fires at enemy Structures while your team holds it.\n\nTemple Guardians spawn to take the Temple back.",
      camps: CAMPS_STAY,
    },
    modPaths: ["skytemple.stormmod", "skytempledata.stormmod"],
    timers: [
      { label: "First Temples", galaxyConst: "libMLCP_gv_mMSkyTempleFirstTempleStartTime_C", consts: ["libMLCP_gv_mMSkyTempleTempleBlessWarningTimeLong_C"], note: "Warning at 2:30" },
      { label: "Next Temples", galaxyConst: "libMLCP_gv_mMSkyTempleTempleCooldown_C", consts: ["libMLCP_gv_mMSkyTempleTempleBlessWarningTimeLong_C"], note: "After the last active Temple stops firing. Warning 30s before" },
    ],
    summons: [
      {
        label: "Defender",
        variants: [
          {
            unitId: "TempleGuardianBoss",
            label: "Melee",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapunitdata.xml",
            abilityNotes: { TempleGuardianMightySwing: ["Used when a Hero is within {Effect:TempleGuardianMightySwingCastScanSearch.Radius} range", "Hits a {Effect:TempleGuardianMightySwingSearch.AreaArray@Arc}° cone of {Effect:TempleGuardianMightySwingSearch.Radius} range"] },
          },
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
    core: {
      abilId: "TempleCoreTornado",
      unitXmlRelPath: "heroesmapmods/battlegroundmapmods/skytempledata.stormmod/base.stormdata/gamedata/luxbazaarmechanicdata/luxbazaarmapunitdata.xml",
      notes: [
        "Cast at an enemy Hero in range",
        "Spawns {Effect:LuxoriaCoreTornadoInitialPersistent.PeriodCount} tornadoes {Effect:LuxoriaCoreTornadoInitialPersistent.PeriodicOffsetArray@Y} from the Core, 2 every 0.5s",
        "Each tornado starts to circle the Core after 1.5s and lasts {Behavior:LuxoriaCoreTornadoTimedLife.Duration}s",
        "A tornado deals {Effect:TempleChampionTornadoDamage.Amount} damage to each Hero it touches, at most once per {Behavior:TempleChampionTornadoDamageCooldown.Duration}s, and pushes it",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Temple capture",
        intro: "A Temple fires while your team holds it. Stand on an enemy Temple for 2s to turn it neutral. A neutral Temple does not fire. After 40 shots, the last 5 fire on their own. The Temple can't be attacked.",
        rows: [
          ["Shot", "Hits one Structure at a time. Only hits Structures. Never targets walls or Healing Fountains."],
          ["Contested", "With Heroes of both teams on it, the Temple turns neutral over 2s. It fires once per second until then."],
          ["Empty", "With no Hero on it, the Temple also turns neutral over 2s and fires until then."],
          ["Final volley", "After a 4s charge, shots 0.19 to 0.31s apart"],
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
          ["Fort and Keep order", "Fixed list per Temple. The next Fort or Keep only when every Structure of the current one is dead."],
          ["In a Fort or Keep", "Closest Structure: outer buildings first, then the Fort or Keep group"],
          ["Core", "Only when every Fort and Keep on the list is gone and the Core isn't invulnerable"],
        ],
        codeBlockSpec: {
          galaxyFile: MLCP,
          matchPattern: "lv_townOuterLoop, UnitGetPosition(libMLCP_gv_mMSkyTemples",
          contextLines: 10,
        },
      },
      {
        title: "Temple activation order",
        intro: "Rounds 1 and 2 always use the same Temples. Later rounds use 1 or 2 Temples at random.",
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
      intro: "On Tomb of the Spider Queen, enemy ranged minions and Heroes drop Gems when they die. Carried Gems drop when you die, so they only count once you turn them in at an Altar.\n\nWhen your team turns in enough Gems, three Webweavers spawn, one in each lane. Each summon raises the number of Gems your team needs for the next one.",
      camps: CAMPS_GONE,
    },
    modPaths: ["tombofthespiderqueen.stormmod"],
    timers: [
      {
        label: "Altars",
        galaxyConst: "libMSOC_gv_mMTombSpiderQueenSpawnTimer_C",
        codeBlockSpec: { galaxyFile: MSOC, matchPattern: "auto27E28056_n = FixedToInt((libMSOC_gv_mMTombSpiderQueenSpawnTimer_C - 4.0));", contextLines: 14 },
      },
      { label: "Webweavers", galaxyConst: "libMSOC_gv_mMTombSpiderQueenSoulEaterSummonTime", note: "After the turn-in" },
      { label: "Altars reopen", galaxyConst: "libMSOC_gv_mMTombSpiderQueenPostAuraWaitTime_C", note: "After the last Webweaver dies" },
      {
        label: "Sand Golem",
        sum: ["libMapM_gv_genericMercBossCampInitialSpawnDelay_C"],
        chain: [{ file: MAPM, fn: "libMapM_gt_StartJungleCampTimers_Func" }],
        note: "After the gates open. The throne room door opens at 2:54",
        codeBlockSpec: { galaxyFile: MAPM, matchPattern: "lv_initialSpawnDelay = libMapM_gv_genericMercBossCampInitialSpawnDelay_C;", contextLines: 2 },
      },
      {
        label: "Sand Golem respawn",
        seconds: 300,
        note: "After it dies. The door opens 10s before",
        codeBlockSpec: { galaxyFile: MSOC, matchPattern: "TimerStart(libMSOC_gv_mMTombSpiderQueenSandGolemDeathTimer, libMSOC_gv_mMTombSpiderQueenSandGolemDeathTimerDuration_C", contextLines: 4 },
      },
    ],
    summons: [
      {
        label: "Webweaver",
        modPaths: ["tombofthespiderqueen.stormmod"],
        variants: [{
          unitId: "SoulEater",
          label: "Webweaver",
          abilityText: { SoulEaterSpawnMinions: "Spawns {Effect:SoulEaterSpawnMinionsPersistent.PeriodCount} Spiders." },
          abilityNotes: { SoulEaterDeathWave: ["Targets Structures first, then Heroes", "Cast range {Abil:SoulEaterDeathWave.Range}", "The wave travels {Effect:SoulEaterDeathWaveLaunchPersistent.PeriodicOffsetArray@Y} range", "+{Effect:SoulEaterDeathWaveDamage.AttributeFactor%}% damage to minions and mercs"] },
        }],
      },
      {
        label: "Spider",
        modPaths: ["tombofthespiderqueen.stormmod"],
        variants: [{ unitId: "SoulEaterMinion", label: "Spider" }],
      },
    ],
    core: {
      abilId: "TombCoreDeathWave",
      stats: { range: { id: "TombCoreDeathWaveInitialSearchRandom", field: "Radius" } },
      notes: [
        "Cast while an enemy Hero is in range",
        "Targets 1 random enemy Hero in range",
        "The wave launches after 1.5s and travels {Effect:TombCoreDeathWaveLaunchPersistent.PeriodicOffsetArray@Y} toward where the target stood",
        "Damages each Hero once",
        "Only hits Heroes",
      ],
    },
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
        title: "Gem turn-in",
        rows: [],
        channel: "CaptureMacGuffin",
      },
      {
        title: "Webweaver wave",
        intro: "3 Webweavers spawn, one per lane.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: MSOC,
          matchPattern: "libNtve_gf_CreateUnitsWithDefaultFacing(1, \"SoulEater\", c_unitCreateIgnorePlacement",
          contextLines: 10,
        },
      },
      {
        title: "Webweaver",
        intro: "A Webweaver is untargetable until it gets near enemy minions or Structures, and for 4s after. Death Wave hits Heroes.",
        rows: [
          ["Basic Attack", "Double damage to minions, mercs and Structures. Doesn't attack Heroes or summons."],
        ],
      },
      {
        title: "Spiders",
        intro: "Spiders, also called Cryptcrawlers, fight in lane for 60s. They attack minions, mercs and Structures, never Heroes.",
        rows: [
          ["Basic Attack", "Double damage to minions, mercs and Structures."],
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
      intro: "On Towers of Doom, Heroes can't attack the enemy Core. Bell Towers take the place of Forts, and Altars rise around the map. Capture an Altar and your Bell Towers fire at the enemy Core.\n\nDestroy an enemy Bell Tower and it switches to your side, so the more you hold, the harder your Altar shots hit. Sappers and the Headless Horseman can also damage the Core.",
      camps: CAMPS_STAY,
    },
    modPaths: ["towersofdoom.stormmod"],
    coreLede: "The Core has {Unit:KingsCore.LifeMax} Health and no Shields. It has no normal attack and Heroes can't damage it.",
    campNames: { SiegeCamp1: "Sapper" },
    timers: [
      { label: "First Altars", galaxyConst: "libMTOD_gv_mMToDScoringEventDelay_C", consts: ["libMTOD_gv_mMToDScoringAltarWarningTime_C"], note: "Warning at 2:30" },
      { label: "Next Altars", galaxyConst: "libMTOD_gv_mMToDAltarRespawnDelay_C", consts: ["libMTOD_gv_mMToDScoringAltarWarningTime_C"], note: "Warning 30s before" },
      { label: "Waygates open", galaxyConst: "libMTOD_gv_mMToDPhaseTwoDelay_C", consts: ["libMTOD_gv_mMToDPhaseTwoWarningTime_C"], note: "If Altars are up at 11:45, they open 30s after the round ends" },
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
        intro: "You can't attack the enemy Core. Only Altars, Sappers and the Headless Horseman damage it. If your team holds all 6 Bell Towers, your Core also shoots theirs.",
        rows: [
          ["Altar capture", "1 + 1 per Bell Tower held"],
          ["Headless Horseman", "4. Bell Towers don't add to it"],
          ["Sapper", "1 per Sapper that reaches the enemy base. Bell Towers don't add to it"],
          ["6-cap", "Hold all 6 Bell Towers. Your Core shoots theirs 2s later, then every 6s, every 3s after 6 shots, until you lose a Tower"],
          ["Core Health", "40"],
          ["Kill Zone", "The Core shells enemies in its base every 0.5s for 150 damage, +25 per minute until minute 30. Each hit takes 20 Armor from Heroes for 3s, up to 40"],
        ],
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "void libMTOD_gf_MMToDAltarFireCannons",
          contextLines: 14,
        },
      },
      {
        title: "Altar capture",
        rows: [],
        channel: "CaptureMacGuffin",
      },
      {
        title: "Bell Tower capture",
        intro: "Destroy an enemy Bell Tower to take it.",
        rows: [
          ["Flip", "The Bell Tower rebuilds for your team 2s after it falls"],
          ["Healing Fountain", "Lost. Other Structures around the Bell Tower die and only come back if the original team retakes it"],
          ["New Bell Tower", "Invulnerable and can't attack for 20s while it repairs. It counts for Altar shots at once"],
        ],
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "void libMTOD_gf_MMToDRespawnTown (",
          contextLines: 96,
        },
      },
      {
        title: "Waygates and Headless Horseman",
        intro: "Destroy an enemy Fort to take it. It switches sides and rebuilds for your team, with its Structures. Until the Waygates open, the Forts are the Bell Towers. After that, the Keeps are.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "void libMTOD_gf_MMToDBossCampFireCannons",
          contextLines: 10,
        },
      },
      {
        title: "Waygates",
        intro: "Each team gets a Waygate in its base. It takes you one way to the middle of the map. They open at 12:00. If Altars are up at 11:45, they wait for the round to end, then 15s, then a 15s warning.",
        rows: [],
        channel: "CaptureMacGuffinTwo",
        codeBlockSpec: {
          galaxyFile: MTOD,
          matchPattern: "bool libMTOD_gt_MMToDStartPhaseTwoTimer_Func",
          contextLines: 45,
        },
      },
      {
        title: "Camps",
        rows: [
          ["Sapper", "3 camps. One at the top of the map, one on each side of the Middle Altar"],
          ["Headless Horseman", "1 camp, between the Top Altars"],
        ],
      },
      {
        title: "Altar spawn patterns",
        intro: "The two Top Altars always come as a pair. Spawns 1 and 5 are the only 3-Altar spawns.",
        rows: [
          ["Sets", "Top pair, Middle, Bottom, Middle + Bottom, or 3 Altars (Top pair + Middle or Bottom)"],
          ["Spawns 2-4, 6-10", "One of the 4 smaller sets. No set repeats until all 4 have spawned."],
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
        intro: "The Headless Horseman is the boss camp. Capture it to fire 4 shots at the enemy Core for 1 damage each. The camp respawns 5 minutes later.",
        rows: [
          ["Basic Attack", "180 damage to every enemy in a sweep in front of him, once per second. Double damage to summons."],
          ["Flying Head", "When a non-minion enemy is within 11 range, he throws his head. It flies for up to 6s and spits one fireball at an enemy within 8 range: 108 damage in 2.25 range, then 27 every 0.5s for 3s. Fireball damage ×1.1 per minute from minute 2 to 30. 3s cooldown after the head returns."],
        ],
      },
      {
        title: "Sappers",
        intro: "Sappers are the siege camp on this map. Captured Sappers walk down a lane and blow themselves up on enemy Structures. A Sapper that reaches the enemy base fires one shot at the Core for 1 damage, then dies.",
        rows: [
          ["Basic Attack", "45 damage every 1s at 4 range. Enemies within 1 range of the impact take 75%. Double damage to minions, mercs and summons."],
          ["Charge", "When an enemy Structure is within 12 range, it stops for 0.375s, then charges. Gains Movement Speed as it runs and takes no damage from Structures."],
          ["Explosion", "1,750 damage to Structures. 187 damage to other units in 2.25 range, ×1.11 per minute until minute 30. Heroes take no damage."],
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
      intro: "On Volskaya Foundry, a Capture Point activates each round. Capture it and your team gets the Triglav Protector, a giant mech with two seats.\n\nOne Hero can drive it alone. With a second Hero inside, one drives and the other shoots.",
      camps: CAMPS_GONE,
    },
    modPaths: ["volskayamechanics.stormmod", "volskayadata.stormmod"],
    campNames: { SiegeCamp1: "Turret", BruiserCamp3: "Heal" },
    campRewards: {
      SiegeCamp1: TURRET_ITEM,
      BruiserCamp3: {
        label: "Healing Pulse",
        startId: "HealingPulseCastSet",
        noDamage: true,
        modPaths: ["overwatchdata.stormmod"],
        xmlRows: [
          { label: "Radius", id: "HealingPulseCastSearch", field: "Radius" },
          { label: "Duration (s)", id: "HealingPulse", field: "Duration", tag: "CBehavior" },
          { label: "Max Health per second (%)", id: "HealingPulseCreateHealerLife", field: "RechargeVitalFraction", scale: 100, note: "35.1% in total" },
          { label: "Max Mana per second (%)", id: "HealingPulseCreateHealerMana", field: "RechargeVitalFraction", scale: 100, note: "23.4% in total" },
        ],
      },
    },
    timers: [
      { label: "First Capture Point", sum: ["libVLSK_gv_mechanicInitialSpawnTimerDuration_C", "libVLSK_gv_warningTimerDuration"], note: "Warning at 2:30" },
      { label: "Protector", seconds: 50, note: "+3s per minute of game time. 80s at 10:00" },
      { label: "Next Capture Point", sum: ["libVLSK_gv_cooldownTimerDuration_C", "libVLSK_gv_warningTimerDuration"], note: "After the Protector dies. Warning 30s before" },
    ],
    summons: [
      {
        label: "Triglav Protector",
        variants: [
          {
            unitId: "VolskayaVehicle",
            label: "Pilot",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/maps/protectors.xml",
            scriptBehaviors: ["VehicleGenericIsMainVehicle"],
            abilityText: {
              VolskayaVehicleCharge: "Charge a target and deal {Effect:VolskayaVehicleChargeDamage.Amount} damage in an area. Non-Heroes take {Effect:VolskayaVehicleChargeDamage.AttributeFactor%}% increased damage.",
              VolskayaVehicleRocketFist: "Launch a Rocket Fist that deals {Effect:VolskayaVehicleRocketFistDamage.Amount} damage to the first Hero or Structure in its path. The rocket pushes away and Stuns Heroes for {Behavior:VolskayaVehicleRocketFistRoot.DurationOverride@Duration} to 1.94 seconds, longer when closer, and disables Structures for {Behavior:VolskayaVehicleRocketFistStructureDebuff.Duration} seconds. Instantly kills Minions in its path.",
              VolskayaVehicleTShield: "Gain {Behavior:VolskayaVehicleTShieldArmor.AllArmorBonus} Armor and Shield nearby allied Heroes for {Behavior:VolskayaVehicleTShield.DamageResponse@ModifyLimit}. Lasts {Behavior:VolskayaVehicleTShield.Duration} seconds.",
            },
            abilityNotes: {
              VolskayaVehicleCharge: ["Damage hits within {Effect:VolskayaVehicleChargeSearchArea.Radius} range on arrival"],
              VolskayaVehicleTShield: ["+{Behavior:VolskayaVehicleTShieldArmorNeuralLinked.AllArmorBonus} Armor with Neural Link"],
            },
          },
          {
            unitId: "VolskayaVehicleGunner",
            label: "Gunner",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/maps/protectors.xml",
            seat: "VolskayaVehicle",
            abilityText: {
              VolskayaVehicleActivateParticleCannon: "Fire the Particle Cannon, dealing {Effect:VolskayaVehicleParticleCannonDamage.Amount} damage in an area.",
              VolskayaVehicleInitiateParticleCannon: "Start extending the range of the Particle Cannon. Reactivate to fire, dealing {Effect:VolskayaVehicleParticleCannonDamage.Amount} damage in the target area.",
              VolskayaVehicleSkyLaser: "Draw a line on the ground, dealing {Effect:VolskayaVehicleSkyLaserInitialDamage.Amount} damage. After 1 second, it explodes for {Effect:VolskayaVehicleSkyLaserSecondaryDamage.Amount} damage.",
              VolskayaVehicleTacticalStrikes: "Toggle to fire missiles at the cursor's location. Each missile deals {Effect:VolskayaVehicleTacticalStrikesDamage.Amount} damage but drains 1 Energy. Reactivate to stop firing. Deals {Effect:VolskayaVehicleTacticalStrikesDamage.AttributeFactor%}% less damage to Structures.",
            },
            abilityNotes: {
              VolskayaVehicleInitiateParticleCannon: ["Range grows from 4 to 19 over 3s"],
              VolskayaVehicleTacticalStrikes: ["Fires every {Effect:VolskayaVehicleTacticalStrikesPersistent.PeriodicPeriodArray}s at the nearest enemy near the target point", "4s of fire at full Energy", "Other gunner abilities are disabled while it fires"],
              VolskayaVehicleSkyLaser: ["The line is 12 long"],
            },
          },
        ],
      },
    ],
    core: {
      abilId: "VolskayaCoreRocketFist",
      stats: { range: { id: "VolskayaCoreRocketFistInitialTargetSearch", field: "Radius" } },
      notes: [
        "Cast while an enemy Hero is in range",
        "Fires a fist at up to {Effect:VolskayaCoreRocketFistInitialTargetSearch.AreaArray@MaxCount} random enemy Heroes in range",
        "Each fist launches after {Effect:VolskayaCoreRocketFistWarningPersistent.PeriodicPeriodArray}s and travels {Effect:VolskayaVehicleRocketFistInitialPersistent.PeriodicOffsetArray@Y} toward where the target stood",
        "A Hero Stunned by one fist is not hit by another",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Capture Point",
        intro: "Capture progress never goes down. Control of the point can change. If the enemy contests the point at 99%, the capture goes to overtime.",
        rows: [
          ["Take control", "Stand on the point alone for 3s"],
          ["Capture", "Hold control for 45s total"],
          ["Decay", "With no Hero on the point, take-control progress drains at 1/4 speed. An enemy team alone on it drains yours at 2x speed"],
          ["Back to neutral", "About 12s with no Hero on the point"],
          ["Overtime", "Progress stays at 99% while an enemy Hero stands on the point"],
          ["Order", "Points activate in order A, B, C, then A again"],
        ],
        codeBlockSpec: {
          galaxyFile: VLSK,
          matchPattern: "libVLSK_gv_capturePointContestTimeGoal_C = 3.0",
          contextLines: 8,
        },
      },
      {
        title: "Conveyor belts",
        intro: "Belts push ground units, Heroes included, 2.56 per second in the direction of the arrows. The push adds to your own movement.",
        rows: [],
      },
      {
        title: "Entering the Protector",
        intro: "Channel the Protector to get in. Stuns, Silences and knockbacks interrupt it.",
        rows: [["Damage over time", "Removed when you get in"]],
        channel: "UseVehiclePersistent",
      },
      {
        title: "Pilot and gunner",
        intro: "The first Hero in drives and the second shoots. Swap moves a Hero to the empty seat and has a 10s cooldown. Two Heroes can't trade seats. When the pilot leaves, the next Hero into the empty pilot seat becomes the pilot.",
        rows: [],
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
          ["Basic Attack", "Double damage to Structures"],
          ["Neural Link", "With both seats filled: +10 Armor, +50% Basic Attack damage, +25% ability and splash damage, 25% faster cooldowns, +25% Energy regen"],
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
        rows: [],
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
      intro: "On Warhead Junction, Warheads spawn across the map in waves. Pick one up and you get a Nuke to fire at enemy Structures.\n\nIf you die before you fire it, you drop the Warhead.",
      camps: CAMPS_STAY,
    },
    modPaths: ["warheadjunction.stormmod", "warheadjunctiondata.stormmod"],
    timers: [
      { label: "First Warheads", galaxyConst: "libMSC2_gv_mMSC2FirstEventDelay_C", consts: ["libMSC2_gv_mMSC2EventWarningDelayGasCanister_C"], note: "Warning at 2:30" },
      { label: "Pickup channel", galaxyConst: "libMSC2_gv_mMSC2NukeArmingDuration_C" },
      { label: "Nuke cooldown", galaxyConst: "libMSC2_gv_mMSC2NukeInterruptDelay_C", note: "After CC interrupts a launch", codeBlockSpec: { galaxyFile: MSC2, matchPattern: "NukeCCedCooldownModifyUnit", contextLines: 10 } },
      { label: "Next Warheads", sum: ["libMSC2_gv_mMSC2RepeatEventDelay_C", "libMSC2_gv_mMSC2EventWarningDelayGasCanister_C", "libMSC2_gv_mMSC2NukeExpireDuration_C"], note: "After the last Warhead of a wave is picked up. Warning 30s before" },
      { label: "Nuke damage step", galaxyConst: "libMSC2_gv_mMSC2NukeDamageScalingDelay_C", note: "+70 damage to Structures and minions per step. Set at pickup" },
    ],
    summons: [],
    effects: [
      { label: "Nuke", startId: "NukeImpactSearchArea" },
    ],
    core: {
      abilId: "WarheadCoreNukeAbility",
      stats: { range: { id: "MapMechanicAbilityTarget", field: "Range" }, missileSpeed: null },
      notes: [
        "Cast at the closest enemy Hero in range",
        "Channels for {Behavior:WarheadCoreCallingDownNuke.Duration}s, then the Nuke lands 4s later",
        "Heroes hit take {Effect:MapMechanicKingsCoreNukeOuterImpactHeroDamage.VitalFractionMax%}% of their max Health. Armor does not reduce it",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Damage",
        intro: "Nukes deal flat damage to Structures and minions. Armor does not reduce it.",
        rows: [
          ["Scaling", "+70 per minute since gates open, set at pickup, no cap"],
          ["Forts, Keeps, Core", "×1.25, plus a burn of 120 per tick, +4.8 per scaling step"],
          ["Burn", "{Behavior:NukeStructureBurnDamage.Duration}s, one tick every {Behavior:NukeStructureBurnDamage.Period}s. A Hero basic attack on the Structure pauses it for {Behavior:NukeStructureHaltDecay.Duration}s"],
        ],
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "NukeDamageScalingOnPickup",
          contextLines: 10,
        },
      },
      {
        title: "Warhead waves",
        intro: "If you die with a Warhead, you drop it. Either team can pick it up. Dropped Warheads don't expire.",
        rows: [
          ["Wave 1", "2 Warheads in one random lane, plus 1 in the middle lane if that lane is not the middle. 2 or 3 in total."],
          ["Waves 2 and 3", "1 Warhead in each of 2 lanes. The empty lane never repeats twice in a row."],
          ["Wave 4", "2 Warheads in one lane, never the wave 1 lane. Plus 1 in the top and bottom lanes, except the lane with 2. 3 or 4 in total."],
          ["Wave 5 and later", "1 Warhead in each of 2 lanes. The empty lane never repeats twice in a row."],
        ],
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "void libMSC2_gf_MMSC2SpawnNukeCanisters",
          contextLines: 40,
        },
      },
      {
        title: "Warhead pickup",
        intro: "When a Hero picks up a Warhead, a Regeneration Globe for their team spawns where the Warhead was.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "\"RegenGlobe\"",
          contextLines: 3,
        },
      },
      {
        title: "Sewage Tunnel",
        intro: "One Sewage Tunnel links the middle of the map on the top side to the middle on the bottom side. It works both ways for both teams. It opens a few seconds after the gates open.",
        rows: [],
        channel: "CaptureMacGuffinTwo",
        codeBlockSpec: {
          galaxyFile: MSC2,
          matchPattern: "if (auto6BD862A7_val == libMSC2_gv_mMToDWaygates[lv_itWaygate].lv_topWaygate)",
          contextLines: 6,
        },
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
      intro: "On Alterac Pass, the teams' Cores have been replaced by Vanndar Stormpike for the Alliance and Drek'Thar for the Horde. Unlike a normal Core, a General fights anyone who comes close, and it has extra Armor for each lane where its team still has a Fort or Keep.\n\nThe objective is the enemy's Prison Camp. Capture it and hold it until your timer runs out, while the enemy tries to take it back. The first team to finish frees three Cavalry, one per lane. They push toward the enemy General and make nearby allied Heroes faster and stronger.",
      camps: CAMPS_GONE,
    },
    modPaths: ["alteracpass.stormmod"],
    coreLede: "The Core is a General. You can attack it once the Fort and Keep in one lane are down. Its stats are below.",
    timers: [
      { label: "First Prison Camp", galaxyConst: "libMMAP_gv_eventTimerDurationStartDuration_C" },
      { label: "Hero channel", galaxyConst: "libMMAP_gv_heroTimeToCap_C" },
      {
        label: "Objective timer",
        galaxyConst: "libMMAP_gv_captureFlagVictoryTimeGoalStart_C",
        max: 55,
        consts: ["libMMAP_gv_captureFlagVictoryTimeGoalTimeIncrement_C", "libMMAP_gv_captureFlagVictoryTimeGoalMax_C"],
        note: "25s in round 1, +10s per round",
      },
      { label: "Guards retake", galaxyConst: "libMMAP_gv_minionTimeToCap_C", note: "Channel" },
      { label: "Guard respawn", galaxyConst: "libMMAP_gv_defenderRespawnTime_C" },
      { label: "Cavalry", seconds: 15, note: "After the objective timer ends" },
      { label: "Prison Camp respawn", galaxyConst: "libMMAP_gv_eventRespawnDurationMin_C", max: 150, note: "-2s per minute of game time, up to -60s" },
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
      {
        label: "Reaver",
        variants: [
          {
            unitId: "ReaverMinion",
            label: "Reaver",
            unitXmlRelPath: "heroesmapmods/battlegroundmapmods/alteracpass.stormmod/base.stormdata/gamedata/reaver.xml",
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
                name: "Lane Armor",
                text: "+{Behavior:WarchiefAlive.ArmorModification@AllArmorBonus} Armor for each lane that still has a Fort or Keep.",
                codeBlockSpec: {
                  galaxyFile: MMAP,
                  matchPattern: "UnitBehaviorRemove(libGame_gv_teams[lv_victimTeam].lv_core, \"WarchiefAlive\", 1);",
                  contextLines: 4,
                },
              },
            ],
          },
        ],
      },
    ],
    mechanics: [
      {
        title: "Prison Camp capture",
        intro: "Channel the enemy Prison Camp to start the objective timer. Channel your own camp back to stop the enemy timer.",
        rows: [
          ["Regen Globes", "1 at 50% progress, 1 at capture"],
        ],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "lv_victoryProgress -= libMMAP_gv_captureFlagCheckPeriod_C",
          contextLines: 10,
        },
      },
      {
        title: "Guards",
        intro: "Each camp has 1 Guard in round 1, +1 per round, up to 4.",
        rows: [],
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
        ],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "libMMAP_gv_aVMechanics[lp_team].lv_cavalryUnitType",
          contextLines: 10,
        },
      },
      {
        title: "Reavers",
        intro: "Reavers take the place of catapults. Your team spawns them in a lane once the enemy loses a Fort or Keep there.",
        rows: [
          ["Fort or Keep lost", "1 Reaver every 3rd wave"],
          ["Fort and Keep lost", "1 Reaver every wave"],
        ],
        codeBlockSpec: {
          galaxyFile: MMAP,
          matchPattern: "libCore_gv_dataMinionData[libCore_ge_MinionTypes_Catapult].lv_unitType",
          contextLines: 4,
        },
      },
      {
        title: "Mud Pits",
        intro: "Mud Pits slow every unit that stands in them, on both teams. The slow grows the longer you stay and ends when you leave.",
        rows: [
          ["Slow per stack", "1.24%, one stack every 0.0625s"],
          ["Max slow", "59.52% at 48 stacks"],
          ["Time to max slow", "3s"],
          ["Recovery", "All stacks drop within 0.125s of leaving"],
        ],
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
      intro: "On Dragon Shire, the Dragon Knight sleeps in a statue in the middle of the map. To wake it, your team has to hold both the top and bottom Shrines at the same time. Then one Hero channels the statue and becomes the Dragon Knight.\n\nIt breaks Structures fast and kicks enemy Heroes out of the way. Shrines stay yours until the enemy captures them.",
      camps: CAMPS_GONE,
    },
    modPaths: ["dragonshire.stormmod"],
    timers: [
      { label: "Shrines", sum: ["libMapM_gv_mMGardensDragonDragonTowerStartTime_C", "libMapM_gv_mMGardensDragonWarningTime_C"], note: "Warning at 1:00" },
      {
        label: "Dragon Knight",
        galaxyConst: "libMapM_gv_mMGardensDragonDragonKnightStartingTime_C",
        note: "+2s per minute of game time. 75s at 10:00",
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "IntToFixed((FixedToInt(libMapM_gv_mMGardensDragonDragonKnightStartingTime_C)+2*FixedToInt(TimerGetElapsed(libGame_gv_gameTimer))/60))",
          contextLines: 8,
        },
      },
      { label: "Next Shrines", sum: ["libMapM_gv_mMGardensDragonDragonTowerRespawnTime_C", "libMapM_gv_mMGardensDragonWarningTime_C"], note: "After the Dragon Knight dies or expires. Warning 30s before" },
    ],
    summons: [
      {
        label: "Dragon Knight",
        variants: [
          {
            unitId: "VehicleDragon",
            label: "Dragon Knight",
            unitXmlRelPath: "heroesdata.stormmod/base.stormdata/gamedata/unitdata.xml",
            abilityNotes: {
              DragonKnightFireBreath: ["60° cone"],
              DragonKnightBullRush: ["Charges {Persistent:DragonKnightBullRushCastPersistent}s after the cast and knocks the Hero far back", "Can't target minions, summons or Structures"],
              DragonKnightRubbleMaker: [
                "Double damage from Basic Attack and Flame Breath to minions, mercs and Structures",
                "Takes 60% less damage from defensive Structures",
                "Death knockback hits enemies within {Effect:VehicleDragonKnightDeathKnockbackSearch.Radius} range",
              ],
            },
          },
        ],
      },
    ],
    core: {
      abilId: "DragonShireCorePetrify",
      stats: { range: { id: "DragonShireCorePetrifyInitialSearchRandom", field: "Radius" } },
      notes: [
        "Cast while an enemy Hero is in range",
        "Targets 1 random enemy Hero in range",
        "Lands where the target stood after 1.5s",
        "A second shot lands 0.75s after the first, 4.6 to 5.8 away from it",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Holding both Shrines",
        intro: "Shrines don't decay. Your team loses a Shrine only when the enemy captures it. While an enemy Hero stands on the circle, the bar stops. If the enemy takes a Shrine during the channel, the statue locks again.",
        rows: [
          ["Capture neutral Shrine", "4s"],
          ["Capture enemy Shrine", "8s"],
          ["Statue channel", "3s"],
          ["Channel cancels on", "Damage taken, or losing a Shrine"],
        ],
        codeBlockSpec: {
          galaxyFile: MAPM,
          matchPattern: "lv_chaosTowersOwned == libMapM_gv_mMGardensDragonDragonTowerObeliskCount_C",
          contextLines: 10,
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
      intro: "On Hanamura Temple, a payload spawns in the middle of the map. Stand next to it to move it toward your team's destination, while the enemy tries to move it toward theirs.\n\nWhen it arrives, it fires at enemy Structures. Two merc camps work differently: one gives your team a Turret item, the other gives vision.",
      camps: CAMPS_STAY,
    },
    modPaths: ["hanamura.stormmod"],
    campNames: { SiegeCamp1: "Turret", BruiserCamp3: "Vision" },
    campRewards: { SiegeCamp1: TURRET_ITEM },
    timers: [
      { label: "First payload", galaxyConst: "libMHmu_gv_mapMechanic_CooldownTimer_Duration", note: "Warning at 2:30" },
      { label: "Next payload", galaxyConst: "libMHmu_gv_mapMechanic_CooldownTimer_Duration", note: "Starts when the payload arrives, before its shots. Warning 30s before" },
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
    core: {
      abilId: "HanamuraCoreBarrage",
      stats: { radius: { id: "HanamuraCoreBarrageSearch", field: "Radius" } },
      notes: [
        "Cast while an enemy Hero is in range",
        "Fires 9 missiles, then 10 more 2.5s later",
        "Each missile lands 1.5s later at a random point within 10 of the Core",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Payload escort",
        intro: "With no allied Heroes near it, the payload stops. The payload can't be attacked.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: NPLD,
          matchPattern: "Payload_AllyMonitor_1",
          contextLines: 12,
        },
      },
      {
        title: "Payload speed",
        rows: [
          ["1 Hero", "2.25 (46% of base Hero Movement Speed)"],
          ["2 Heroes", "2.75 (57%)"],
          ["3 or more Heroes", "3.25 (67%)"],
          ["Who counts", "Heroes within 8 range. Cho'gall counts as 1 Hero. Misha and each Lost Viking count as 1 Hero each."],
        ],
        codeBlockSpec: {
          galaxyFile: "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/gamedata/payload.xml",
          matchPattern: "<CBehaviorBuff id=\"Payload_AllyMonitor_2\">",
          contextLines: 10,
        },
      },
      {
        title: "Payload blockers",
        intro: "Blockers in front of the payload stop it. A Nydus Worm in its way dies. Force Wall, Devouring Maw, Arreat Crater, Concussive Blast scrap, El'Druin's Might and Entomb stop it until they expire.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: "heroesmapmods/battlegroundmapmods/hanamura.stormmod/base.stormdata/gamedata/effectdata.xml",
          matchPattern: "<CEffectSet id=\"PayloadBlockedObstacleFoundSet\">",
          contextLines: 6,
        },
      },
      {
        title: "Contested payload",
        intro: "With Heroes from both teams near it, the payload stops.",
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
          ["Lane", "One enemy Fort or Keep pair, then the other. It hits the one with more Structure Health. Ties pick at random."],
          ["In a Fort or Keep", "Towers, then gates, then Healing Fountains, then the Fort or Keep itself. Walls are never targeted."],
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
          ["Route A", "First route. Passes the top Recon camp for the left side and the bottom Recon camp for the right side."],
          ["Route B", "Second route. Passes the enemy Hard camp."],
          ["Route C", "Third route. Passes the enemy Turret camp. The shortest route."],
          ["After a delivery", "Progress resets for both teams. Only the delivering team moves to its next route. After Route C it goes back to Route A."],
        ],
        codeBlockSpec: {
          galaxyFile: MHMU,
          matchPattern: "libMHmu_gv_payloadPaths[libGame_gv_teamOrderIndex_C][3]",
          contextLines: 6,
        },
      },
      {
        title: "Recon camps",
        rows: [
          ["Recon camp", "Kill the 3 Henchmen to make it your Watch Tower. It gives vision around it. Your Henchmen respawn there after 1s and can be attacked right away. It does not decay and stays yours until the enemy takes it."],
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
      intro: "On Braxis Holdout, two beacons activate, one at the top and one at the bottom. Hold both and your team's Holding Cell fills with Zerg.\n\nWhen one cell is full, both cells open and each team's Zerg attack the other base. A fuller cell sends a bigger wave.",
      camps: CAMPS_GONE,
    },
    modPaths: ["braxisholdout.stormmod", "braxisholdoutdata.stormmod"],
    campAbilityText: {
      TerranArchangelBulletstorm: "Unleash a hail of bullets in a line in front of the caster, dealing {Effect:TerranArchangelDefenderBulletstormImpactDamage.Amount} damage over {Persistent:TerranArchangelDefenderBulletstormCreateDamagePersistent}s.",
    },
    timers: [
      { label: "First beacons", sum: ["libSCHO_gv_mMHO_FirstAttackEventDuration_C", "libSCHO_gv_mMHO_AttackEventWarningDuration_C"], note: "Warning at 1:00" },
      { label: "Beacon capture", galaxyConst: "libSCHO_gv_mMHO_CapturePointCaptureTime_C", note: "6s against an enemy beacon, back through neutral" },
      { label: "Drop Pod", galaxyConst: "libSCHO_gv_zergDropPodCooldownTime_C", note: "Cooldown per team" },
      { label: "Next beacons", sum: ["libSCHO_gv_mMHO_AttackEventDuration_C", "libSCHO_gv_mMHO_AttackEventWarningDuration_C"], note: "After the Zerg waves die. Warning 30s before" },
      { label: "Archangel", seconds: 300 },
      { label: "Next Archangel", seconds: 250, note: "After capture" },
      { label: "First Regen Globe", galaxyConst: "libSCHO_gv_mMHO_RegenGlobeCoolupTime_C", note: "Globes from the generators do not expire" },
      { label: "Regen Globe", galaxyConst: "libSCHO_gv_mMHO_RegenGlobeCoolupTime_C", note: "After a pickup" },
    ],
    summons: [
      {
        label: "Zerg Wave",
        modPaths: ["braxisholdoutdata.stormmod"],
        variants: [
          { unitId: "ZergZergling", label: "Zergling" },
          { unitId: "ZergBaneling", label: "Baneling" },
          { unitId: "ZergHydralisk", label: "Hydralisk" },
          { unitId: "ZergGuardian", label: "Guardian" },
          { unitId: "ZergUltralisk", label: "Ultralisk" },
        ],
      },
    ],
    core: {
      abilId: "BraxisCoreMissileStorm",
      notes: [
        "Cast at an enemy Hero in range",
        "Fires {Effect:BraxisCoreMissileStormTargetPersistent.PeriodCount} missiles at the target, one every {Effect:BraxisCoreMissileStormTargetPersistent.PeriodicPeriodArray}s",
        "Each missile lands {Effect:BraxisCoreMissileStormLaunchPersistent.ExpireDelay}s after launch",
        "Skips Heroes it targeted in the last {Behavior:BraxisCoreMissileStormTargetMarker.Duration}s",
        "Only hits Heroes",
      ],
    },
    mechanics: [
      {
        title: "Beacons",
        intro: "Your cell only charges while your team holds both beacons. If each team holds one, neither cell charges.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "int libSCHO_gf_MMHOGetHiveControlBeaconOwners ()",
          contextLines: 12,
        },
      },
      {
        title: "Holding Cells",
        intro: "A cell charges 2% every 0.75s, 37.5s from 0 to 100%. Your charge stays when your team loses the beacons. Both cells open when either reaches 100%. A team at 40% gets a wave sized for 40%.",
        rows: [],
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
          ["Drop Pod", "3 Zerglings + 1 Hydralisk near a Guardian or Ultralisk's target. At most 6 per team each wave, 13s apart."],
          ["Crowd control", "50% shorter on every Zerg"],
          ["Targets", "Structures in range first"],
        ],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "void libSCHO_gf_MMHOModifySpawnProgressVariables",
          contextLines: 12,
        },
      },
      {
        title: "Wave lanes",
        intro: "The first wave picks a random lane. Later waves alternate between the two lanes. The two teams' waves always attack in opposite lanes. The lit cage shows the lane.",
        rows: [],
        codeBlockSpec: {
          galaxyFile: SCHO,
          matchPattern: "libSCHO_gv_mMHO_AttackLane = (3 - libSCHO_gv_mMHO_AttackLane);",
          contextLines: 6,
        },
      },
      {
        title: "Archangel",
        intro: "The captured Archangel pushes a lane. Its gun can't target Heroes, but its Mortar and Bulletstorm hit them. Its Health and ability damage depend on the game time when it spawns.",
        rows: [
          ["Lane", "Enemy lane with a living Fort first, then most Structure Health. Keeps if both Forts are gone. Ties pick at random."],
          ["Basic Attack", "Double damage to minions and mercs"],
          ["Mortar", "Every 3s at one enemy between 3.5 and 9 range, never Structures. 1s later, 250 damage in 1.5 range. Double damage to minions and mercs."],
          ["Bulletstorm", "Fired at a Structure within 9 range. The line is 16 long and hits Heroes too."],
        ],
      },
      {
        title: "Zerg units",
        rows: [
          ["Zergling", "Half damage to Heroes"],
          ["Baneling", "Targets minions and Structures. Explodes in 3 range. Heroes in the blast take 300."],
          ["Ultralisk", "Other enemies within 1.5 range of the target take 50"],
        ],
      },
    ],
  },
];
