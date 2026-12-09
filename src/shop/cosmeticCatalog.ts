import type { HornStyleId } from '../types/platform';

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

export interface InteriorThemeOption {
  id: string;
  name: string;
  description: string;
  accentHex: string;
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
  key: 'roofRack' | 'bullbarTrim';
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
    id: 'paint_laterite_red',
    name: 'Laterite Clay Crimson',
    description: 'Deep Kerala red earth gloss finish with metallic flake.',
    hex: '#7c2419',
    roughness: 0.24,
    metalness: 0.48,
    priceInr: 2200,
  },
  {
    id: 'paint_monsoon_slate',
    name: 'Monsoon Storm Slate',
    description: 'Low-sheen tactical blue-grey clearcoat.',
    hex: '#2b3644',
    roughness: 0.34,
    metalness: 0.52,
    priceInr: 2400,
  },
  {
    id: 'paint_sandstone_tan',
    name: 'Wayanad Sandstone',
    description: 'Matte desert-ochre expedition finish.',
    hex: '#8f7752',
    roughness: 0.56,
    metalness: 0.18,
    priceInr: 2600,
  },
  {
    id: 'paint_saffron_rescue',
    name: 'Ghat Rescue Amber',
    description: 'High-visibility orange recovery service paint.',
    hex: '#b84b14',
    roughness: 0.24,
    metalness: 0.38,
    priceInr: 3100,
  },
  {
    id: 'paint_obsidian_matte',
    name: 'Obsidian Matte Armor',
    description: 'Satin-black bedliner-style trail armor coat.',
    hex: '#1c2026',
    roughness: 0.68,
    metalness: 0.25,
    priceInr: 3500,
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
    priceInr: 1200,
  },
  {
    id: 'decal_forest_gold',
    name: 'Malabar Brass Livery',
    description: 'Brushed brass-gold recovery trim stripe.',
    hex: '#d4a017',
    priceInr: 1500,
  },
  {
    id: 'decal_stealth_charcoal',
    name: 'Stealth Blackout Trim',
    description: 'Low-contrast dark gunmetal beltline trim.',
    hex: '#262b33',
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
    priceInr: 2500,
  },
  {
    id: 'rim_brushed_silver',
    name: 'Machined Raw Alloy',
    description: 'Bright machined aluminum finish with crimson beadlock.',
    spokeHex: '#cbd5e1',
    beadlockHex: '#dc2626',
    priceInr: 2800,
  },
  {
    id: 'rim_matte_black',
    name: 'Matte Black Beadlock',
    description: 'Stealth matte-black spokes with brushed steel ring.',
    spokeHex: '#181a1f',
    beadlockHex: '#94a3b8',
    priceInr: 2400,
  },
];

export const INTERIOR_THEME_OPTIONS: InteriorThemeOption[] = [
  {
    id: 'interior_charcoal_utilitarian',
    name: 'Utilitarian Charcoal',
    description: 'Factory rugged dark vinyl cabin trim.',
    accentHex: '#f97316',
    priceInr: 0,
  },
  {
    id: 'interior_saddle_tan',
    name: 'Saddle Tan Heritage',
    description: 'Warm tan accent stitching & cabin lighting tone.',
    accentHex: '#d97706',
    priceInr: 1900,
  },
  {
    id: 'interior_monsoon_steel',
    name: 'Monsoon Steel',
    description: 'Cool brushed steel interior accent lighting.',
    accentHex: '#38bdf8',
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
    priceInr: 1600,
  },
  {
    id: 'horn_rally_twin',
    hornStyle: 'rally_twin',
    name: 'Rally Twin-Tone',
    description: 'Crisp high-frequency twin disc trail horn.',
    priceInr: 1800,
  },
  {
    id: 'horn_expedition_low',
    hornStyle: 'expedition_low',
    name: 'Expedition Low Bass',
    description: 'Deep low-register heavy off-road horn.',
    priceInr: 1700,
  },
];

export const ACCESSORY_OPTIONS: AccessoryOption[] = [
  {
    id: 'acc_roof_expedition',
    key: 'roofRack',
    name: 'Expedition Overland Cargo Pack',
    description: 'Adds spare expedition crate & extra traction boards on the roof rack (cosmetic only).',
    priceInr: 2800,
  },
  {
    id: 'acc_bullbar_trim',
    key: 'bullbarTrim',
    name: 'Aux Trail Spotlights & Brush Guard Trim',
    description: 'Adds twin yellow auxiliary bullbar spotlights (cosmetic only).',
    priceInr: 2400,
  },
];

// Optional future paid expansion packs — strictly zero pay-to-win and gated until real payment credentials exist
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

export function resolvePaintOption(id: string): PaintOption {
  return PAINT_OPTIONS.find((p) => p.id === id) ?? PAINT_OPTIONS[0];
}

export function resolveDecalOption(id: string): DecalOption {
  return DECAL_OPTIONS.find((d) => d.id === id) ?? DECAL_OPTIONS[0];
}

export function resolveRimOption(id: string): RimOption {
  return RIM_OPTIONS.find((r) => r.id === id) ?? RIM_OPTIONS[0];
}
