import { ArrowUpRight, Heart, Palette, Sparkles } from 'lucide-react'
import type { T } from '../lib/i18n'
import { MAPLE_SERVERS, getMapleServerLabel } from '../lib/mapleServers'
import type { MapleServer } from '../types'
import type { Summary } from '../lib/calculations'

export type HomeStyle = { classic: boolean; toggle: () => void }

export function HomeSwitch({ t, style }: { t: T; style: HomeStyle }) {
  return <button type="button" className="home-switch" onClick={style.toggle}>
    <Palette size={15} aria-hidden />{style.classic ? t.sales.cute : t.sales.classic}
  </button>
}

export function HomeSales({ t, summary, open }: {
  t: T; summary: Summary; open: (server: MapleServer) => void
}) {
  const amount = (n: number) => n.toLocaleString('ko-KR') + t.units.raw
  return <section className="aya-pocket">
    <div className="pocket-title">
      <div>
        <span><Heart size={14} fill="currentColor" />{t.sales.title}</span>
        <h2>{t.sales.total}</h2>
      </div>
      <img alt="" src="/assets/ipch/mascot-calculator.png" />
      <Sparkles className="pocket-stars" size={21} aria-hidden />
    </div>
    {MAPLE_SERVERS.map(world => {
      const { active, expected } = summary.listings[world]
      return <button key={world} type="button" className={'pocket-world ' + world}
        onClick={() => open(world)} title={t.sales.manage}>
        <span className="pocket-top">
          <b>{getMapleServerLabel(t, world)}</b>
          <span>{t.sales.active} {active}{t.misc.records}</span>
          <ArrowUpRight size={18} aria-label={t.sales.manage} />
        </span>
        <strong>{amount(summary.ayaHeld[world])}</strong>
        <span className="pocket-next">{t.sales.expected} <b>{amount(expected)}</b></span>
      </button>
    })}
  </section>
}
