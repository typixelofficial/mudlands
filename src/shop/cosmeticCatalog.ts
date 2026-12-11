import type {
  BumperStyleId,
  ExhaustStyleId,
  HeadlightStyleId,
  HornStyleId,
  MirrorStyleId,
  TyreProfileId,
  VehicleCustomization,
  VehiclePartBuild,
} from '../types/platform';

export interface PaintOption {
  id: string;
  name: string;
  description: string;
  hex: string;
  roughness: number;
  metalness: number;
  priceInr: number;
}

export interface DecalOption {
  id: string;
  name: string;
  description: string;
  hex: string;
  priceInr: number;
}

export interface RimOption {
  id: string;
  name: string;
  description: string;
  spokeHex: string;
  beadlockHex: string;
  priceInr: number;
}

export interface TyreOption {
  id: TyreProfileId;
  name: string;
  description: string;
  widthScale: number;
  radiusScale: number;
  bumpScale: number;
  priceInr: number;
}

export interface BumperOption {
  id: BumperStyleId;
  name: string;
  description: string;
  priceInr: number;
}

export interface HeadlightOption {
  id: HeadlightStyleId;
  name: string;
  description: string;
  tintHex: string;
  priceInr: number;
}

export interface ExhaustOption {
  id: ExhaustStyleId;
  name: string;
  description: string;
  priceInr: number;
}

export interface MirrorOption {
  id: MirrorStyleId;
  name: string;
  description: string;
  priceInr: number;
}

export interface InteriorThemeOption {
  id: string;
  name: string;
  description: string;
  accentHex: string;
  seatHex: string;
  dashHex: string;
  trimHex: string;
  priceInr: number;
}

export interface HornOption {
  id: string;
  hornStyle: HornStyleId;
  name: string;
  description: string;
  priceInr: number;
}

export interface AccessoryOption {
  id: string;
  key: 'roofRack' | 'bullbarTrim' | 'rollCage' | 'winchMount' | 'mudguards';
  name: string;
  description: string;
  priceInr: number;
}

export interface PremiumPackBlueprint {
  id: string;
  category: 'vehicle_pack' | 'map_pack' | 'mission_pack' | 'cosmetic_bundle' | 'season_pass';
  title: string;
  subtitle: string;
  plannedPriceDisplay: string;
  contents: string[];
  statusLabel: string;
}

export const PAINT_OPTIONS: PaintOption[] = [
  {
    id: 'paint_olive_expedition',
    name: 'Malabar Forest Olive',
    description: 'Factory clearcoat forest green built for Western Ghats trails.',
    hex: '#2e3d30',
    roughness: 0.26,
    metalness: 0.44,
    priceInr: 0,
  },
  {
    id: 'paint_obsidian_matte',
    name: 'Obsidian Matte Armor',
    description: 'Satin-black bedliner-style trail armor coat.',
    hex: '#1c2026',
    roughness: 0.68,
    metalness: 0.25,
    priceInr: 1800,
  },
  {
    id: 'paint_laterite_red',
    name: 'Laterite Clay Crimson',
    description: 'Deep Kerala red earth gloss finish with metallic flake.',
    hex: '#7c2419',
    roughness: 0.24,
    metalness: 0.48,
    priceInr: 1600,
  },
  {
    id: 'paint_monsoon_slate',
    name: 'Monsoon Storm Slate',
    description: 'Low-sheen tactical blue-grey clearcoat.',
    hex: '#2b3644',
    roughness: 0.34,
    metalness: 0.52,
    priceInr: 1800,
  },
  {
    id: 'paint_sandstone_tan',
    name: 'Wayanad Sandstone',
    description: 'Matte desert-ochre expedition finish.',
    hex: '#8f7752',
    roughness: 0.56,
    metalness: 0.18,
    priceInr: 1900,
  },
  {
    id: 'paint_saffron_rescue',
    name: 'Ghat Rescue Amber',
    description: 'High-visibility burnt orange off-road service paint.',
    hex: '#c24e12',
    roughness: 0.24,
    metalness: 0.38,
    priceInr: 2200,
  },
  {
    id: 'paint_ivory_classic',
    name: 'Travancore Ivory White',
    description: 'Classic heritage glossy off-white inspired by vintage Indian sedans.',
    hex: '#e7e4d8',
    roughness: 0.22,
    metalness: 0.2,
    priceInr: 1500,
  },
  {
    id: 'paint_navy_command',
    name: 'Arabian Sea Navy',
    description: 'Deep metallic maritime blue with clearcoat depth.',
    hex: '#1b3556',
    roughness: 0.24,
    metalness: 0.54,
    priceInr: 2100,
  },
  {
    id: 'paint_gunmetal_raw',
    name: 'Brushed Steel Metallic',
    description: 'Raw industrial metallic grey with subtle satin reflection.',
    hex: '#4e5866',
    roughness: 0.32,
    metalness: 0.72,
    priceInr: 2400,
  },
  {
    id: 'paint_rally_yellow',
    name: 'Sahya Rally Gold',
    description: 'Competition-spec ochre yellow built for misty ghat stages.',
    hex: '#d99a16',
    roughness: 0.24,
    metalness: 0.34,
    priceInr: 2500,
  },
];

export const DECAL_OPTIONS: DecalOption[] = [
  {
    id: 'decal_none',
    name: 'Factory Amber Stripe',
    description: 'Standard Mudlands beltline accent stripe.',
    hex: '#ea580c',
    priceInr: 0,
  },
  {
    id: 'decal_ivory_heritage',
    name: 'Heritage Ivory Trim',
    description: 'Classic warm off-white expedition livery accent.',
    hex: '#e7e5d8',
    priceInr: 900,
  },
  {
    id: 'decal_forest_gold',
    name: 'Malabar Brass Livery',
    description: 'Brushed brass-gold recovery trim stripe.',
    hex: '#d4a017',
    priceInr: 1200,
  },
  {
    id: 'decal_stealth_charcoal',
    name: 'Stealth Blackout Trim',
    description: 'Low-contrast dark gunmetal beltline trim.',
    hex: '#262b33',
    priceInr: 1100,
  },
  {
    id: 'decal_rally_crimson',
    name: 'Ghats Rally Number Livery',
    description: 'Crimson motorsport racing side stripes & hood flash.',
    hex: '#dc2626',
    priceInr: 1600,
  },
  {
    id: 'decal_expedition_teal',
    name: 'Backwater Overland Stripe',
    description: 'Coastal teal expedition graphics and badge accent.',
    hex: '#0d9488',
    priceInr: 1400,
  },
];

export const RIM_OPTIONS: RimOption[] = [
  {
    id: 'rim_steel_gunmetal',
    name: 'Gunmetal Trail Alloys',
    description: 'Stock 6-spoke gunmetal alloy with amber beadlock ring.',
    spokeHex: '#343b46',
    beadlockHex: '#ea580c',
    priceInr: 0,
  },
  {
    id: 'rim_bronze_forged',
    name: 'Forged Trail Bronze',
    description: 'Satin bronze 6-spoke off-road rim with charcoal beadlock.',
    spokeHex: '#7d5c38',
    beadlockHex: '#27272a',
    priceInr: 1800,
  },
  {
    id: 'rim_brushed_silver',
    name: 'Machined Raw Alloy',
    description: 'Bright machined aluminum finish with crimson beadlock.',
    spokeHex: '#cbd5e1',
    beadlockHex: '#dc2626',
    priceInr: 2000,
  },
  {
    id: 'rim_matte_black',
    name: 'Matte Black Beadlock',
    description: 'Stealth matte-black spokes with brushed steel ring.',
    spokeHex: '#181a1f',
    beadlockHex: '#94a3b8',
    priceInr: 1900,
  },
  {
    id: 'rim_vintage_chrome',
    name: 'Heritage Chrome Steel',
    description: 'Mirror-polished classic dish steel rim for retro builds.',
    spokeHex: '#e2e8f0',
    beadlockHex: '#94a3b8',
    priceInr: 2200,
  },
  {
    id: 'rim_rally_gold',
    name: 'Competition Rally Gold',
    description: 'Motorsport gold multi-spoke rally wheel.',
    spokeHex: '#ca8a04',
    beadlockHex: '#18181b',
    priceInr: 2400,
  },
];

export const TYRE_OPTIONS: TyreOption[] = [
  {
    id: 'tyre_all_terrain',
    name: 'All-Terrain Balanced',
    description: 'Balanced Kerala highway and laterite gravel compound.',
    widthScale: 1.0,
    radiusScale: 1.0,
    bumpScale: 0.07,
    priceInr: 0,
  },
  {
    id: 'tyre_mud_terrain',
    name: 'Extreme Mud-Terrain 35"',
    description: 'Wide aggressive mud lugs for deep monsoon clay and bog crossings.',
    widthScale: 1.18,
    radiusScale: 1.08,
    bumpScale: 0.12,
    priceInr: 2600,
  },
  {
    id: 'tyre_rally_gravel',
    name: 'Rally Stage Gravel',
    description: 'Reinforced directional sidewall built for high-speed ghat hairpins.',
    widthScale: 1.08,
    radiusScale: 1.02,
    bumpScale: 0.09,
    priceInr: 2200,
  },
  {
    id: 'tyre_highway_tour',
    name: 'Highway Endurance',
    description: 'Lower rolling resistance touring profile for NH-66 long hauls.',
    widthScale: 0.94,
    radiusScale: 0.98,
    bumpScale: 0.04,
    priceInr: 1600,
  },
];

export const SUSPENSION_LIFT_OPTIONS: Array<{
  inches: 0 | 2 | 4 | 6;
  liftMeters: number;
  id: string;
  name: string;
  description: string;
  priceInr: number;
}> = [
  { inches: 0, liftMeters: 0, id: 'lift_0', name: 'Factory Stance', description: 'Standard calibrated ride height.', priceInr: 0 },
  { inches: 2, liftMeters: 0.05, id: 'lift_2', name: '2" Trail Lift Kit', description: 'Improved approach angle over ruts and rocks.', priceInr: 1800 },
  { inches: 4, liftMeters: 0.10, id: 'lift_4', name: '4" Monsoon Lift', description: 'Heavy-duty long-travel springs for deep water crossings.', priceInr: 3200 },
  { inches: 6, liftMeters: 0.15, id: 'lift_6', name: '6" Extreme Crawler Lift', description: 'Maximum portal-style ground clearance for rock gardens.', priceInr: 4800 },
];

export const BUMPER_OPTIONS: BumperOption[] = [
  { id: 'bumper_stock', name: 'Factory Bumper', description: 'Clean OEM steel front bumper.', priceInr: 0 },
  { id: 'bumper_steel_bullbar', name: 'Heavy Steel Bullbar', description: 'Full-width tubular bush guard with reinforced uprights.', priceInr: 2100 },
  { id: 'bumper_winch_heavy', name: 'Overland Winch Bumper', description: 'Armored plate bumper with recovery shackles and skid plate.', priceInr: 2900 },
  { id: 'bumper_stubby_crawler', name: 'Stubby Rock Bumper', description: 'Compact high-clearance stinger bar for steep rock climbs.', priceInr: 2400 },
];

export const HEADLIGHT_OPTIONS: HeadlightOption[] = [
  { id: 'hl_halogen', name: 'Warm Halogen Classic', description: 'Traditional warm tungsten beams.', tintHex: '#ffebd0', priceInr: 0 },
  { id: 'hl_led_halo', name: 'Daylight LED Halo', description: 'Crisp 6000K white LED projector optics.', tintHex: '#f0f9ff', priceInr: 1800 },
  { id: 'hl_amber_rally', name: 'Monsoon Fog Amber', description: 'Deep amber fog-piercing rally lamps for misty hills.', tintHex: '#fbbf24', priceInr: 1900 },
  { id: 'hl_quad_bar', name: 'Quad LED Roof & Bar', description: 'High-output auxiliary roof bar + twin hood floodlights.', tintHex: '#fff7ed', priceInr: 2600 },
];

export const EXHAUST_OPTIONS: ExhaustOption[] = [
  { id: 'exh_stock', name: 'Factory Rear Exhaust', description: 'Standard under-chassis tailpipe.', priceInr: 0 },
  { id: 'exh_snorkel_stack', name: 'Snorkel & Vertical Stack', description: 'A-pillar wading snorkel plus vertical steel exhaust stack.', priceInr: 2400 },
  { id: 'exh_dual_chrome', name: 'Dual Chrome Tips', description: 'Twin polished stainless rear tips with deeper growl.', priceInr: 1900 },
  { id: 'exh_rally_side', name: 'Side-Exit Rally Pipe', description: 'Short side-exit performance pipe for maximum clearance.', priceInr: 2200 },
];

export const MIRROR_OPTIONS: MirrorOption[] = [
  { id: 'mir_stock', name: 'Factory Utility Mirrors', description: 'Standard matte black wing mirrors.', priceInr: 0 },
  { id: 'mir_vintage_chrome', name: 'Chrome Classic Mirrors', description: 'Polished vintage chrome stalks and housings.', priceInr: 1100 },
  { id: 'mir_wide_tow', name: 'Extended Tow Mirrors', description: 'Wide dual-arm commercial towing mirrors.', priceInr: 1500 },
  { id: 'mir_rally_aero', name: 'Carbon Aero Mirrors', description: 'Low-profile motorsport mirrors.', priceInr: 1700 },
];

export const INTERIOR_THEME_OPTIONS: InteriorThemeOption[] = [
  {
    id: 'interior_charcoal_utilitarian',
    name: 'Utilitarian Charcoal',
    description: 'Factory rugged dark vinyl cabin trim.',
    accentHex: '#f97316',
    seatHex: '#1f242c',
    dashHex: '#181c22',
    trimHex: '#f97316',
    priceInr: 0,
  },
  {
    id: 'interior_saddle_tan',
    name: 'Saddle Tan Heritage',
    description: 'Warm tan leatherette bolsters & amber stitching.',
    accentHex: '#d97706',
    seatHex: '#5c3a21',
    dashHex: '#2b2019',
    trimHex: '#d97706',
    priceInr: 1800,
  },
  {
    id: 'interior_monsoon_steel',
    name: 'Monsoon Steel',
    description: 'Cool brushed steel interior trim and slate upholstery.',
    accentHex: '#38bdf8',
    seatHex: '#2c3645',
    dashHex: '#1d242e',
    trimHex: '#38bdf8',
    priceInr: 1900,
  },
  {
    id: 'interior_rally_crimson',
    name: 'Rally Sport Alcantara',
    description: 'Dark suede cabin with crimson motorsport accents.',
    accentHex: '#ef4444',
    seatHex: '#231c1e',
    dashHex: '#181416',
    trimHex: '#ef4444',
    priceInr: 2200,
  },
  {
    id: 'interior_ivory_royal',
    name: 'Classic Ivory Cabin',
    description: 'Vintage cream upholstery inspired by heritage Indian saloons.',
    accentHex: '#eab308',
    seatHex: '#a89f8d',
    dashHex: '#3a352d',
    trimHex: '#d8ceb8',
    priceInr: 2100,
  },
];

export const HORN_OPTIONS: HornOption[] = [
  {
    id: 'horn_factory',
    hornStyle: 'factory',
    name: 'Factory Dual-Tone 4x4',
    description: 'Standard 400Hz / 500Hz off-road utility horn.',
    priceInr: 0,
  },
  {
    id: 'horn_kerala_bus',
    hornStyle: 'kerala_bus',
    name: 'Ghat Highway Air Horn',
    description: 'Resonant dual-trumpet mountain pass air horn.',
    priceInr: 1400,
  },
  {
    id: 'horn_rally_twin',
    hornStyle: 'rally_twin',
    name: 'Rally Twin-Tone',
    description: 'Crisp high-frequency twin disc trail horn.',
    priceInr: 1600,
  },
  {
    id: 'horn_expedition_low',
    hornStyle: 'expedition_low',
    name: 'Expedition Low Bass',
    description: 'Deep low-register heavy off-road horn.',
    priceInr: 1500,
  },
];

export const ACCESSORY_OPTIONS: AccessoryOption[] = [
  {
    id: 'acc_roof_expedition',
    key: 'roofRack',
    name: 'Expedition Roof Rack',
    description: 'Steel safari roof basket with spare crate and recovery traction boards.',
    priceInr: 2200,
  },
  {
    id: 'acc_bullbar_trim',
    key: 'bullbarTrim',
    name: 'Aux Trail Spotlights',
    description: 'Twin high-contrast amber auxiliary spotlights on front bar.',
    priceInr: 1800,
  },
  {
    id: 'acc_roll_cage',
    key: 'rollCage',
    name: 'External Steel Roll Cage',
    description: 'Reinforced tubular exterior roll cage for steep ghat trails.',
    priceInr: 2800,
  },
  {
    id: 'acc_front_winch',
    key: 'winchMount',
    name: '12,000 lb Front Winch',
    description: 'Visible braided steel winch drum, roller fairlead and recovery hook.',
    priceInr: 2400,
  },
  {
    id: 'acc_mudguards',
    key: 'mudguards',
    name: 'Heavy Rubber Mudflaps',
    description: 'Oversized Kerala monsoon mudguards with metallic brackets.',
    priceInr: 950,
  },
];

export const PREMIUM_PACK_BLUEPRINTS: PremiumPackBlueprint[] = [
  {
    id: 'pack_ghats_vehicles',
    category: 'vehicle_pack',
    title: 'Western Ghats Utility Pack',
    subtitle: 'Planned expansion vehicles (Cosmetic & class variety)',
    plannedPriceDisplay: '₹249 (Planned)',
    contents: ['Classic 4x4 Pickup Truck', 'Heavy Logging Cargo 4x4', '4 Exclusive Paint Finishes'],
    statusLabel: 'Pending Store Credentials',
  },
  {
    id: 'pack_mud02_highrange',
    category: 'map_pack',
    title: 'MUD-02 High-Range Tea Estates',
    subtitle: 'Planned misty mountain hairpin & waterfall region',
    plannedPriceDisplay: '₹299 (Planned)',
    contents: ['MUD-02 Mountain Region', 'Steep Hairpin Climbs', '10 New Exploration Landmarks'],
    statusLabel: 'In Development',
  },
  {
    id: 'pack_recovery_missions',
    category: 'mission_pack',
    title: 'Monsoon Recovery Contracts',
    subtitle: 'Planned winch extraction & heavy haul missions',
    plannedPriceDisplay: '₹149 (Planned)',
    contents: ['12 Timed Winch Recoveries', 'Flooded Ford Escorts', 'Rescue Livery Set'],
    statusLabel: 'In Development',
  },
  {
    id: 'pack_overland_cosmetics',
    category: 'cosmetic_bundle',
    title: 'Overland Expedition Cosmetic Bundle',
    subtitle: 'Purely visual paints, liveries, rims & horn pack',
    plannedPriceDisplay: '₹199 (Planned)',
    contents: ['6 Metallic & Matte Paints', '4 Beadlock Alloy Finishes', 'All 4 Synthesized Horns'],
    statusLabel: 'Pending Store Credentials',
  },
];

export function resolvePaintOption(id?: string): PaintOption {
  return PAINT_OPTIONS.find((p) => p.id === id) ?? PAINT_OPTIONS[0];
}

export function resolveDecalOption(id?: string): DecalOption {
  return DECAL_OPTIONS.find((d) => d.id === id) ?? DECAL_OPTIONS[0];
}

export function resolveRimOption(id?: string): RimOption {
  return RIM_OPTIONS.find((r) => r.id === id) ?? RIM_OPTIONS[0];
}

export function resolveTyreOption(id?: string): TyreOption {
  return TYRE_OPTIONS.find((t) => t.id === id) ?? TYRE_OPTIONS[0];
}

export function resolveHeadlightOption(id?: string): HeadlightOption {
  return HEADLIGHT_OPTIONS.find((h) => h.id === id) ?? HEADLIGHT_OPTIONS[0];
}

export function resolveInteriorThemeOption(id?: string): InteriorThemeOption {
  return INTERIOR_THEME_OPTIONS.find((i) => i.id === id) ?? INTERIOR_THEME_OPTIONS[0];
}

export interface ResolvedVehicleBuild extends VehiclePartBuild {
  effectivePaintHex: string;
  paintHex: string;
  paintRoughness: number;
  paintMetalness: number;
  decalHex: string;
  rimSpokeHex: string;
  rimBeadlockHex: string;
  tyreWidthScale: number;
  tyreRadiusScale: number;
  liftMeters: number;
  headlightId: HeadlightStyleId;
  mirrorId: MirrorStyleId;
}

/**
 * Resolves the effective customization build for a specific vehicle,
 * merging any per-vehicle saved overrides on top of global defaults.
 */
export function resolveEffectiveVehicleBuild(
  customization: VehicleCustomization,
  vehicleId: string,
  defaultPaintHex?: string
): ResolvedVehicleBuild {
  const override = customization.perVehicleBuilds?.[vehicleId] ?? {};
  const paintId = override.paintId ?? customization.paintId ?? 'paint_olive_expedition';
  const paintOpt = resolvePaintOption(paintId);
  const usesStarterDefault =
    !override.paintId &&
    paintId === 'paint_olive_expedition' &&
    vehicleId !== 'malabar-4x4-mk1' &&
    Boolean(defaultPaintHex);
  const effectivePaintHex = usesStarterDefault && defaultPaintHex ? defaultPaintHex : paintOpt.hex;

  const decalId = override.decalId ?? customization.decalId ?? 'decal_none';
  const decalOpt = resolveDecalOption(decalId);
  const rimId = override.rimId ?? customization.rimId ?? 'rim_steel_gunmetal';
  const rimOpt = resolveRimOption(rimId);
  const tyreId = override.tyreId ?? customization.tyreId ?? 'tyre_all_terrain';
  const tyreOpt = resolveTyreOption(tyreId);
  const suspensionLiftIn = override.suspensionLiftIn ?? customization.suspensionLiftIn ?? 0;
  const headlightStyleId = override.headlightStyleId ?? customization.headlightStyleId ?? 'hl_halogen';
  const mirrorStyleId = override.mirrorStyleId ?? customization.mirrorStyleId ?? 'mir_stock';

  return {
    paintId,
    effectivePaintHex,
    paintHex: effectivePaintHex,
    paintRoughness: paintOpt.roughness,
    paintMetalness: paintOpt.metalness,
    decalId,
    decalHex: decalOpt.hex,
    rimId,
    rimSpokeHex: rimOpt.spokeHex,
    rimBeadlockHex: rimOpt.beadlockHex,
    tyreId,
    tyreWidthScale: tyreOpt.widthScale,
    tyreRadiusScale: tyreOpt.radiusScale,
    suspensionLiftIn,
    liftMeters: suspensionLiftIn * 0.0254,
    bumperId: override.bumperId ?? customization.bumperId ?? 'bumper_stock',
    headlightStyleId,
    headlightId: headlightStyleId,
    interiorThemeId: override.interiorThemeId ?? customization.interiorThemeId ?? 'interior_charcoal_utilitarian',
    hornId: override.hornId ?? customization.hornId ?? 'factory',
    roofRack: override.roofRack ?? customization.roofRack ?? false,
    bullbarTrim: override.bullbarTrim ?? customization.bullbarTrim ?? false,
    rollCage: override.rollCage ?? customization.rollCage ?? false,
    winchMount: override.winchMount ?? customization.winchMount ?? false,
    exhaustId: override.exhaustId ?? customization.exhaustId ?? 'exh_stock',
    mirrorStyleId,
    mirrorId: mirrorStyleId,
    mudguards: override.mudguards ?? customization.mudguards ?? true,
  };
}
