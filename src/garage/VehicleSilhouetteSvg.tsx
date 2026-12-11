import type { VehicleCategory } from '../types/game';

interface VehicleSilhouetteSvgProps {
  category: VehicleCategory;
  paintHex: string;
  className?: string;
}

/** Crisp technical side-profile vector preview for every MUDLANDS vehicle class */
export function VehicleSilhouetteSvg({
  category,
  paintHex,
  className = 'w-full h-16',
}: VehicleSilhouetteSvgProps) {
  const isCar =
    category === 'classic_car' || category === 'rally_car' || category === 'street_car';
  const isBike = category === 'offroad_bike' || category === 'adventure_moto';

  return (
    <svg viewBox="0 0 260 110" className={className} aria-hidden="true">
      <ellipse cx="130" cy="96" rx={isBike ? 82 : 108} ry="6" fill="rgba(0,0,0,0.5)" />

      {category === 'jeep_4x4' && (
        <g>
          <path
            d="M44 68 L48 44 L86 42 L106 24 L178 24 L188 46 L210 50 L214 68 Z"
            fill={paintHex}
            stroke="#0f172a"
            strokeWidth="2.5"
          />
          <path d="M110 29 L142 29 L142 45 L97 45 Z" fill="#1e293b" />
          <path d="M148 29 L174 29 L181 45 L148 45 Z" fill="#1e293b" />
          <rect x="34" y="60" width="14" height="12" rx="1" fill="#334155" />
          <rect x="208" y="62" width="12" height="10" rx="1" fill="#334155" />
          <rect x="108" y="18" width="68" height="4" fill="#475569" />
          <circle cx="80" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="80" cy="76" r="9" fill="#64748b" />
          <circle cx="182" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="182" cy="76" r="9" fill="#64748b" />
        </g>
      )}

      {isCar && (
        <g>
          <path
            d={
              category === 'classic_car'
                ? 'M34 72 Q36 52 54 48 L82 46 Q102 25 142 25 Q172 25 186 46 L214 50 Q226 56 226 72 Z'
                : category === 'street_car'
                  ? 'M28 74 L38 54 L84 48 L114 31 L168 31 L194 49 L224 52 L228 74 Z'
                  : 'M34 72 L40 50 L82 46 L104 28 L166 28 L192 48 L220 50 L224 72 Z'
            }
            fill={paintHex}
            stroke="#0f172a"
            strokeWidth="2.5"
          />
          <path
            d="M108 33 L138 33 L138 48 L92 48 Z"
            fill="#1e293b"
          />
          <path
            d="M144 33 L166 33 L182 48 L144 48 Z"
            fill="#1e293b"
          />
          {category === 'rally_car' && (
            <path d="M210 48 L226 32 L232 34 L220 49 Z" fill="#f97316" />
          )}
          <circle cx="76" cy="78" r="17" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="76" cy="78" r="8" fill="#cbd5e1" />
          <circle cx="186" cy="78" r="17" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="186" cy="78" r="8" fill="#cbd5e1" />
        </g>
      )}

      {isBike && (
        <g>
          {/* Rear swingarm & main chassis frame */}
          <path
            d="M84 74 L126 56 L168 74 M126 56 L112 36 L146 42 L176 54"
            fill="none"
            stroke="#334155"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Front telescopic fork & handlebars */}
          <line x1="84" y1="74" x2="108" y2="26" stroke="#94a3b8" strokeWidth="4.5" />
          <line x1="100" y1="26" x2="118" y2="26" stroke="#e2e8f0" strokeWidth="4" />
          {/* Fuel tank & sculpted body fairing */}
          <path
            d="M104 38 Q124 28 144 42 L140 54 L108 52 Z"
            fill={paintHex}
            stroke="#0f172a"
            strokeWidth="2"
          />
          {/* Saddle */}
          <path d="M138 44 Q158 46 178 42 L180 50 L140 52 Z" fill="#18181b" />
          {/* High front mudguard & engine block */}
          <path
            d={category === 'offroad_bike' ? 'M64 44 Q82 38 100 44' : 'M66 56 Q84 48 98 56'}
            fill="none"
            stroke={paintHex}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <rect x="116" y="54" width="24" height="18" rx="3" fill="#475569" />
          <line x1="138" y1="68" x2="184" y2="58" stroke="#cbd5e1" strokeWidth="4.5" strokeLinecap="round" />
          {/* Front & rear spoked wheels */}
          <circle cx="84" cy="74" r="20" fill="none" stroke="#111317" strokeWidth="7" />
          <circle cx="84" cy="74" r="14" fill="none" stroke="#64748b" strokeWidth="2" />
          <circle cx="84" cy="74" r="4" fill="#cbd5e1" />
          <circle cx="172" cy="74" r="20" fill="none" stroke="#111317" strokeWidth="7" />
          <circle cx="172" cy="74" r="14" fill="none" stroke="#64748b" strokeWidth="2" />
          <circle cx="172" cy="74" r="4" fill="#cbd5e1" />
        </g>
      )}

      {category === 'pickup_truck' && (
        <g>
          <path
            d="M36 68 L40 44 L86 41 L108 23 L148 23 L152 46 L222 46 L224 68 Z"
            fill={paintHex}
            stroke="#0f172a"
            strokeWidth="2.5"
          />
          <path d="M111 28 L143 28 L146 44 L96 44 Z" fill="#1e293b" />
          <path d="M154 27 L166 27 L176 46 L154 46" fill="none" stroke="#cbd5e1" strokeWidth="3.5" />
          <rect x="28" y="61" width="14" height="10" rx="1" fill="#334155" />
          <circle cx="76" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="76" cy="76" r="9" fill="#94a3b8" />
          <circle cx="188" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="188" cy="76" r="9" fill="#94a3b8" />
        </g>
      )}

      {category === 'tractor' && (
        <g>
          <path d="M52 60 L56 36 L132 34 L138 62 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="86" y="12" width="6" height="25" fill="#334155" />
          <path d="M138 56 L142 18 L196 18 L194 56" fill="none" stroke="#1e293b" strokeWidth="4" />
          <rect x="136" y="14" width="66" height="6" fill={paintHex} />
          <rect x="38" y="48" width="16" height="16" fill="#334155" />
          <path d="M148 56 Q178 36 206 58" fill="none" stroke={paintHex} strokeWidth="7" />
          <circle cx="74" cy="78" r="16" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="74" cy="78" r="7" fill="#e2e8f0" />
          <circle cx="176" cy="71" r="24" fill="#111317" stroke="#475569" strokeWidth="4" />
          <circle cx="176" cy="71" r="11" fill="#eab308" />
        </g>
      )}

      {category === 'flatbed_truck' && (
        <g>
          <path d="M36 68 L38 24 L94 24 L98 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="43" y="30" width="38" height="18" fill="#1e293b" />
          <rect x="98" y="54" width="132" height="14" fill="#475569" stroke="#0f172a" strokeWidth="2" />
          <rect x="98" y="28" width="7" height="30" fill="#64748b" />
          <rect x="106" y="68" width="52" height="9" fill="#1e293b" />
          <circle cx="68" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="68" cy="76" r="9" fill="#cbd5e1" />
          <circle cx="192" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="192" cy="76" r="9" fill="#cbd5e1" />
        </g>
      )}

      {category === 'recovery_truck' && (
        <g>
          <path d="M38 68 L40 24 L96 24 L100 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="45" y="30" width="38" height="18" fill="#1e293b" />
          <rect x="54" y="17" width="30" height="6" fill="#f59e0b" />
          <rect x="100" y="46" width="118" height="22" fill={paintHex} stroke="#0f172a" strokeWidth="2" />
          <path d="M126 48 L216 18 L220 26 L138 56 Z" fill="#334155" stroke="#0f172a" strokeWidth="2" />
          <line x1="216" y1="24" x2="216" y2="54" stroke="#e2e8f0" strokeWidth="2" />
          <circle cx="70" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="70" cy="76" r="9" fill="#eab308" />
          <circle cx="186" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="186" cy="76" r="9" fill="#eab308" />
        </g>
      )}

      {category === 'log_truck' && (
        <g>
          <path d="M34 68 L38 24 L94 24 L98 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="42" y="30" width="38" height="18" fill="#1e293b" />
          <rect x="96" y="14" width="5" height="44" fill="#94a3b8" />
          <rect x="98" y="56" width="134" height="12" fill="#334155" />
          <rect x="122" y="20" width="6" height="40" fill="#dc2626" />
          <rect x="206" y="20" width="6" height="40" fill="#dc2626" />
          <rect x="108" y="42" width="120" height="12" rx="3" fill="#6b4226" />
          <rect x="112" y="30" width="114" height="11" rx="3" fill="#7c4d2b" />
          <circle cx="68" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="68" cy="75" r="9" fill="#94a3b8" />
          <circle cx="192" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="192" cy="75" r="9" fill="#94a3b8" />
        </g>
      )}

      {(category === 'cargo_truck' || category === 'monster_truck') && (
        <g>
          <path d="M34 68 L36 22 L92 22 L96 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <path d="M46 22 L92 12 L92 22 Z" fill={paintHex} />
          <rect x="40" y="29" width="38" height="18" fill="#1e293b" />
          <rect x="98" y="14" width="132" height="54" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2.5" />
          <rect x="98" y="56" width="132" height="6" fill="#dc2626" />
          {[116, 136, 156, 176, 196, 214].map((x) => (
            <line key={x} x1={x} y1="16" x2={x} y2="54" stroke="#cbd5e1" strokeWidth="2" />
          ))}
          <circle cx="66" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="66" cy="75" r="9" fill="#f59e0b" />
          <circle cx="194" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="194" cy="75" r="9" fill="#f59e0b" />
        </g>
      )}
    </svg>
  );
}
