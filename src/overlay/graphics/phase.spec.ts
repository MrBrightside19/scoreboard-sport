import { describe, expect, it } from 'vitest'
import {
  canToggleLineup,
  canToggleStats,
  isStatsPreviewWindow,
  isVirginKickoff,
  lineupToggleTarget,
  statsToggleTarget,
} from '@/overlay/graphics/phase'
import { createDefaultScoreboardState } from '@/sports/scoreboardState'
import type { ScoreboardState } from '@/sports/scoreboardState'

function hockey(overrides: Partial<ScoreboardState> = {}): ScoreboardState {
  return {
    ...createDefaultScoreboardState('Local', 'Visita', '20:00', 'hockey'),
    ...overrides,
  }
}

function football(overrides: Partial<ScoreboardState> = {}): ScoreboardState {
  return {
    ...createDefaultScoreboardState('Local', 'Visita', '00:00', 'football'),
    ...overrides,
  }
}

describe('isVirginKickoff', () => {
  it('es true en hockey P1 0-0 con el reloj de patada inicial', () => {
    expect(isVirginKickoff(hockey())).toBe(true)
  })

  it('es true en fútbol P1 0-0 desde 00:00', () => {
    expect(isVirginKickoff(football())).toBe(true)
  })

  it('deja de serlo si avanza el reloj, hay gol, cambia el periodo o hay descanso', () => {
    expect(isVirginKickoff(hockey({ timeGame: '19:59' }))).toBe(false)
    expect(isVirginKickoff(hockey({ goalLocal: 1 }))).toBe(false)
    expect(isVirginKickoff(hockey({ gamePeriod: 2 }))).toBe(false)
    expect(isVirginKickoff(hockey({ intermissionActive: true }))).toBe(false)
  })
})

describe('canToggleLineup', () => {
  it('solo permite nómina al inicio, con cards activas', () => {
    expect(canToggleLineup(hockey(), true)).toBe(true)
    expect(canToggleLineup(hockey(), false)).toBe(false)
  })

  it('no reaparece al final del reglamentario ni en descanso', () => {
    expect(
      canToggleLineup(
        hockey({
          overlayGraphic: 'final',
          gamePeriod: 3,
          timeGame: '00:00',
          isPaused: true,
        }),
        true,
      ),
    ).toBe(false)
    expect(
      canToggleLineup(hockey({ intermissionActive: true }), true),
    ).toBe(false)
  })
})

describe('canToggleStats / isStatsPreviewWindow', () => {
  it('permite estadísticas durante el descanso', () => {
    expect(
      canToggleStats(hockey({ intermissionActive: true }), true),
    ).toBe(true)
    expect(
      canToggleStats(hockey({ intermissionActive: true }), false),
    ).toBe(false)
  })

  it('permite vista previa al pausar el último periodo cumplido', () => {
    const endOfRegulation = hockey({
      gamePeriod: 3,
      timeGame: '00:00',
      isPaused: true,
    })
    expect(isStatsPreviewWindow(endOfRegulation)).toBe(true)
    expect(canToggleStats(endOfRegulation, true)).toBe(true)
  })

  it('permite vista previa en alargue pausado', () => {
    const overtime = hockey({
      gamePeriod: 4,
      timeGame: '04:12',
      isPaused: true,
    })
    expect(isStatsPreviewWindow(overtime)).toBe(true)
    expect(canToggleStats(overtime, true)).toBe(true)
  })

  it('no muestra estadísticas con el reloj en marcha', () => {
    expect(
      canToggleStats(hockey({ isPaused: false, timeGame: '12:00' }), true),
    ).toBe(false)
  })

  it('en fútbol, alarme al cumplir el segundo tiempo pausado', () => {
    const endOfFootball = football({
      gamePeriod: 2,
      timeGame: '45:00',
      isPaused: true,
    })
    expect(isStatsPreviewWindow(endOfFootball)).toBe(true)
  })
})

describe('toggle targets', () => {
  it('alterna nómina con el marcador en vivo', () => {
    expect(lineupToggleTarget(hockey({ overlayGraphic: 'lineup' }))).toBe('live')
    expect(lineupToggleTarget(hockey({ overlayGraphic: 'live' }))).toBe('lineup')
  })

  it('en descanso alterna break y live; al final, final y live', () => {
    expect(
      statsToggleTarget(
        hockey({ intermissionActive: true, overlayGraphic: 'break' }),
      ),
    ).toBe('live')
    expect(
      statsToggleTarget(
        hockey({ intermissionActive: true, overlayGraphic: 'live' }),
      ),
    ).toBe('break')
    expect(
      statsToggleTarget(
        hockey({ intermissionActive: false, overlayGraphic: 'final' }),
      ),
    ).toBe('live')
    expect(
      statsToggleTarget(
        hockey({ intermissionActive: false, overlayGraphic: 'live' }),
      ),
    ).toBe('final')
  })
})
