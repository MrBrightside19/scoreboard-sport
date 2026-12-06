import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_OVERLAY_COMPACT_ALIGN,
  DEFAULT_OVERLAY_SCOREBOARD_STYLE,
  normalizeOverlayCompactAlign,
  normalizeOverlayScoreboardStyle,
} from '@/config/scoreboardStyles'
import {
  getOverlayCompactAlign,
  getOverlayScoreboardStyle,
  isOverlayGraphicsEnabled,
  setUserPreferences,
} from '@/utils/userPreferences'
import {
  normalizeOverlayGraphicPhase,
  normalizeScoreboardCore,
  createScoreboardCore,
} from '@/types/scoreboard'
import { resetScoreboardPlay } from '@/sports/scoreboardState'
import { createDefaultScoreboardState } from '@/sports/scoreboardState'
import { parsePlaygroundPhase, parsePlaygroundSession } from '@/overlay/graphics/session'

describe('estilos de overlay', () => {
  it('normaliza compacto y alineación con valores por defecto', () => {
    expect(normalizeOverlayScoreboardStyle('compact')).toBe('compact')
    expect(normalizeOverlayScoreboardStyle('bug')).toBe('bug')
    expect(normalizeOverlayScoreboardStyle('otro')).toBe(
      DEFAULT_OVERLAY_SCOREBOARD_STYLE,
    )
    expect(normalizeOverlayCompactAlign('left')).toBe('left')
    expect(normalizeOverlayCompactAlign('right')).toBe('right')
    expect(normalizeOverlayCompactAlign('arriba')).toBe(
      DEFAULT_OVERLAY_COMPACT_ALIGN,
    )
  })
})

describe('preferencias de cards', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('persiste alineación compacta y el interruptor de cards', () => {
    setUserPreferences({
      overlayScoreboardStyle: 'compact',
      overlayCompactAlign: 'left',
      overlayGraphicsEnabled: false,
    })

    expect(getOverlayScoreboardStyle()).toBe('compact')
    expect(getOverlayCompactAlign()).toBe('left')
    expect(isOverlayGraphicsEnabled()).toBe(false)
  })

  it('ignora valores inválidos guardados en localStorage', () => {
    localStorage.setItem(
      'scoreboard:userPreferences',
      JSON.stringify({
        overlayScoreboardStyle: 'xl',
        overlayCompactAlign: 'top',
        overlayGraphicsEnabled: 'no',
      }),
    )

    expect(getOverlayScoreboardStyle()).toBe('bug')
    expect(getOverlayCompactAlign()).toBe('center')
    expect(isOverlayGraphicsEnabled()).toBe(true)
  })
})

describe('fase overlayGraphic en el estado', () => {
  it('acepta las cuatro fases y cae a live si el valor es viejo', () => {
    expect(normalizeOverlayGraphicPhase('lineup')).toBe('lineup')
    expect(normalizeOverlayGraphicPhase('break')).toBe('break')
    expect(normalizeOverlayGraphicPhase('final')).toBe('final')
    expect(normalizeOverlayGraphicPhase('nomina', 'live')).toBe('live')
  })

  it('al reiniciar el marcador vuelve a nómina', () => {
    const playing = createDefaultScoreboardState('A', 'B', '08:00', 'hockey')
    playing.overlayGraphic = 'live'
    playing.goalLocal = 2
    expect(resetScoreboardPlay(playing).overlayGraphic).toBe('lineup')
  })

  it('migra un estado sin overlayGraphic a live', () => {
    const base = createScoreboardCore()
    const core = normalizeScoreboardCore({ localTeam: 'A' }, base)
    expect(core.overlayGraphic).toBe('live')
  })
})

describe('sesión del playground', () => {
  it('mapea lineup legado a prematch y descarta estilos raros', () => {
    expect(parsePlaygroundPhase('lineup')).toBe('prematch')
    expect(
      parsePlaygroundSession({
        sport: 'football',
        phase: 'break',
        overlayStyle: 'compact',
        banner: 'goal',
      }),
    ).toEqual({
      sport: 'football',
      phase: 'break',
      overlayStyle: 'compact',
      banner: 'goal',
    })
    expect(parsePlaygroundSession({ overlayStyle: 'huge' }).overlayStyle).toBe(
      'bug',
    )
  })
})
