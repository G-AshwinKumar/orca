// @vitest-environment happy-dom
// Perf contract for PR #59852: unsupported remote chats must not subscribe to or scan
// runtimeEnvironments on unrelated app-store publications while popovers are closed, and an open
// HarnessSwitchHostUpdateNotice must not re-render on unrelated publications at N/10N scale.
import { Profiler } from 'react'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type { PublicKnownRuntimeEnvironment } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { useStructuredAgentSessionOptions } from '../structured/use-structured-agent-session-options'
import { HarnessSwitchHostUpdateNotice } from './HarnessSwitchHostUpdateNotice'

const { released } = vi.hoisted(() => ({ released: vi.fn(() => true) }))

vi.mock(
  '../../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch-release',
  () => ({ isAgentSessionProviderSwitchReleased: released })
)

const TARGET_ENV_ID = 'env-target'

function makeEnvironments(count: number, targetName = 'Mac Mini'): PublicKnownRuntimeEnvironment[] {
  const list: PublicKnownRuntimeEnvironment[] = []
  for (let index = 0; index < count; index += 1) {
    const id = index === count - 1 ? TARGET_ENV_ID : `env-${index}`
    list.push({
      id,
      name: id === TARGET_ENV_ID ? targetName : `Server ${index}`,
      endpoints: [
        { id: `ep-${index}`, kind: 'websocket', label: 'WebSocket', endpoint: 'wss://h' }
      ],
      preferredEndpointId: `ep-${index}`,
      createdAt: 1,
      updatedAt: 1,
      lastUsedAt: null,
      runtimeId: id
    })
  }
  return list
}

function setUnsupportedStatus(): void {
  useAppStore.getState().setRuntimeEnvironmentStatus(TARGET_ENV_ID, {
    status: {
      runtimeId: TARGET_ENV_ID,
      rendererGraphEpoch: 1,
      graphStatus: 'ready',
      authoritativeWindowId: null,
      liveTabCount: 0,
      liveLeafCount: 0,
      capabilities: []
    },
    checkedAt: 1
  })
}

beforeEach(() => {
  released.mockReturnValue(true)
  useAppStore.setState({ runtimeEnvironments: [] })
  setUnsupportedStatus()
})

afterEach(() => {
  cleanup()
  useAppStore.setState({ runtimeEnvironments: [] })
  useAppStore.getState().setRuntimeEnvironmentStatus(TARGET_ENV_ID, { status: null, checkedAt: 0 })
})

it('registers zero extra appStore subscriptions for unsupported remote chats while popover is closed', () => {
  useAppStore.setState({ runtimeEnvironments: makeEnvironments(50) })
  const subscribeSpy = vi.spyOn(useAppStore, 'subscribe')
  try {
    released.mockReturnValue(false)
    subscribeSpy.mockClear()
    const unreleased = renderHook(() =>
      useStructuredAgentSessionOptions({
        agent: 'claude',
        sessionId: 'session-1',
        target: { kind: 'environment', environmentId: TARGET_ENV_ID },
        transportEnabled: false,
        isVisible: false,
        providerVisible: false,
        fence: null,
        turnId: null,
        unloadedTurnRevisions: undefined,
        mutate: async () => null
      })
    )
    const unreleasedCount = subscribeSpy.mock.calls.length
    unreleased.unmount()

    released.mockReturnValue(true)
    subscribeSpy.mockClear()
    const unsupported = renderHook(() =>
      useStructuredAgentSessionOptions({
        agent: 'claude',
        sessionId: 'session-1',
        target: { kind: 'environment', environmentId: TARGET_ENV_ID },
        transportEnabled: false,
        isVisible: false,
        providerVisible: false,
        fence: null,
        turnId: null,
        unloadedTurnRevisions: undefined,
        mutate: async () => null
      })
    )
    const unsupportedCount = subscribeSpy.mock.calls.length
    unsupported.unmount()

    expect(unreleasedCount).toBe(1)
    expect(unsupportedCount).toBe(1)
  } finally {
    subscribeSpy.mockRestore()
  }
})

it('triggers zero re-renders across 100 unrelated store writes at 50 and 500 environments, and updates on catalog change', () => {
  for (const count of [50, 500]) {
    cleanup()
    useAppStore.setState({ runtimeEnvironments: makeEnvironments(count, 'Mac Mini') })
    let renders = 0
    render(
      <Profiler
        id="host-update-notice"
        onRender={() => {
          renders += 1
        }}
      >
        <HarnessSwitchHostUpdateNotice environmentId={TARGET_ENV_ID} onUpdate={() => {}} />
      </Profiler>
    )
    expect(renders).toBe(1)
    expect(screen.getByRole('status').textContent).toContain('Mac Mini')

    act(() => {
      for (let write = 0; write < 100; write += 1) {
        useAppStore.setState({ remoteServerUpdateDialogOpeningId: write + 1 })
      }
    })
    expect(renders).toBe(1)

    act(() => {
      useAppStore.setState({ runtimeEnvironments: makeEnvironments(count, 'Mac Studio') })
    })
    expect(renders).toBe(2)
    expect(screen.getByRole('status').textContent).toContain('Mac Studio')
  }
})
