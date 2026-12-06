import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useScoreboardStore } from '@/stores/scoreboard'
import { parseTimeToSeconds } from '@/utils/clock'

const T0 = Date.parse('2026-10-15T21:00:00.000Z')

describe('penalidades en la mesa', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('interpola el tiempo restante sin esperar al persist', () => {
    const store = useScoreboardStore()
    store.state.sport = 'hockey'
    store.state.isPaused = false
    store.state.intermissionActive = false
    store.state.timeGame = '10:00'
    store.state.updatedAt = new Date(T0).toISOString()
    store.state.penaltiesLocal = [
      {
        id: 'p1',
        playerId: 'j1',
        player: '7',
        penaltyTypeId: 'minor',
        infraction: '',
        time: '01:30',
      },
    ]

    const [live] = store.currentDisplayPenalties('local', T0 + 20_000)
    expect(live?.time).toBe('01:10')
    expect(store.state.penaltiesLocal[0]?.time).toBe('01:30')
  })

  it('materializa el descuento y quita la falta al llegar a 00:00', () => {
    const store = useScoreboardStore()
    store.state.sport = 'hockey'
    store.state.isPaused = false
    store.state.intermissionActive = false
    store.state.timeGame = '10:00'
    store.state.updatedAt = new Date(T0).toISOString()
    store.state.penaltiesLocal = [
      {
        id: 'p1',
        playerId: 'j1',
        player: '7',
        penaltyTypeId: 'minor',
        infraction: '',
        time: '00:04',
      },
    ]

    const moved = store.catchUpRunningClock(T0 + 5_000)
    expect(moved).toBe(true)
    expect(store.state.penaltiesLocal).toHaveLength(0)
    expect(parseTimeToSeconds(store.state.timeGame)).toBe(595)
  })

  it('no descuenta en pausa aunque pase el tiempo de pared', () => {
    const store = useScoreboardStore()
    store.state.sport = 'hockey'
    store.state.isPaused = true
    store.state.timeGame = '10:00'
    store.state.updatedAt = new Date(T0).toISOString()
    store.state.penaltiesLocal = [
      {
        id: 'p1',
        playerId: 'j1',
        player: '7',
        penaltyTypeId: 'minor',
        infraction: '',
        time: '01:30',
      },
    ]

    expect(store.catchUpRunningClock(T0 + 30_000)).toBe(false)
    expect(store.currentDisplayPenalties('local', T0 + 30_000)[0]?.time).toBe(
      '01:30',
    )
  })
})
