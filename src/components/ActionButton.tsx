import { useT } from "../i18n";

export function ArmoryButton({onClick, num}: {onClick: () => void; num: number}) {
    const t = useT();
    return (
            <button className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                ${(num > 0) ? 
                    'border-amber-700 bg-amber-900/20 text-amber-300 hover:bg-amber-900/40' : 
                    'border-zinc-700 bg-zinc-900 text-amber-500/80 hover:border-amber-700 hover:text-amber-400'
                }`}
                onClick={onClick}>
                <span className="text-[11px] opacity-70">⚔</span>
                {t('armory')} 
                {(num > 0) && (<span className="text-[9px] bg-amber-800/60 text-amber-200 px-1 py-px rounded-sm">{num}</span>)}
            </button>
    );
}

export function VehicleEquipmentButton({onClick, num}: {onClick: () => void; num: number}) {
    const t = useT();
    return (
            <button className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                ${(num > 0) ? 
                    'border-blue-700 bg-blue-900/20 text-blue-300 hover:bg-blue-900/30' : 
                    'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-blue-800 hover:text-blue-400'
                }`}
                onClick={onClick}>
                <span className="text-[11px] opacity-70">⚙</span>
                {t('vehicleEquipmentLabel')} 
                {(num > 0) && (<span className="text-[9px] bg-blue-800/60 text-blue-200 px-1 py-px rounded-sm">{num}</span>)}
            </button>
    );
}

export function VeteranButton({onClick, num, max}: {onClick: () => void; num: number; max: number}) {
    const t = useT();
    return (
            <button className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                ${(num > 0) ? 
                    'border-yellow-700 bg-yellow-900/20 text-yellow-300 hover:bg-yellow-900/30' : 
                    'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-yellow-800 hover:text-yellow-400'
                }`}
                onClick={onClick}>
                <span className="text-[11px] opacity-70">★</span>
                {t('veteranLabel')}
                <span className="flex gap-0.5 ml-0.5">
                  {Array.from({ length: max }).map((_, i) => (
                    <span key={i} className={`inline-block w-1.5 h-1.5 rounded-full ${i < num ? 'bg-yellow-400' : 'bg-zinc-700'}`} />
                  ))}
                </span>
            </button>
    );
}
