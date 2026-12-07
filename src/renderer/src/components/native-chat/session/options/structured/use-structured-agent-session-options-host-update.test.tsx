// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { create } from 'zustand'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { AppStateViewContext, type AppStateView } from '@/store/retained-views/app-state-view'
import { AGENT_SESSION_SWITCH_PROVIDER_CAPABILITY } from '../../../../../../../shared/agent-session/capabilities/agent-session-runtime-capabilities'
import type { PublicKnownRuntimeEnvironment } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { RuntimeStatus } from '../../../../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { useStructuredAgentSessionOptions } from './use-structured-agent-session-options'

const { released } = vi.hoisted(() => ({ released: vi.fn(() => true) }))

vi.mock(
  '../../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch-release',
  () => ({ isAgentSessionProviderSwitchReleased: released })
)

const ENV_ID = 'env-mac-mini'

function remoteEnv(
  overrides: Partial<PublicKnownRuntimeEnvironment> = {}
): PublicKnownRuntimeEnvironment {
  return {
    id: ENV_ID,
    name: 'Mac Mini',
    endpoints: [
      { id: 'ep-1', kind: 'websocket', label: 'WebSocket', endpoint: 'wss://mac-mini.example' }
    ],
    preferredEndpointId: 'ep-1',
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: null,
    runtimeId: ENV_ID,
    ...overrides
  }
}

function setHostStatus(capabilities: RuntimeStatus['capabilities'] | null): void {
  const status: RuntimeStatus | null = capabilities
    ? {
        runtimeId: ENV_ID,
        rendererGraphEpoch: 1,
        graphStatus: 'ready',
        authoritativeWindowId: null,
        liveTabCount: 0,
        liveLeafCount: 0,
        capabilities
      }
    : null
  useAppStore.getState().setRuntimeEnvironmentStatus(ENV_ID, {
    status,
    checkedAt: status ? 1 : 0
  })
}

function renderOptions(target: { kind: 'local' } | { kind: 'environment'; environmentId: string }) {
  return renderHook(() =>
    useStructuredAgentSessionOptions({
      agent: 'claude',
      sessionId: 'session-1',
      target,
      transportEnabled: false,
      isVisible: false,
      providerVisible: false,
      fence: null,
      turnId: null,
      unloadedTurnRevisions: undefined,
      mutate: async () => null
    })
  )
}

beforeEach(() => {
  released.mockReturnValue(true)
  useAppStore.setState({ runtimeEnvironments: [remoteEnv()] })
  setHostStatus(null)
})

afterEach(() => {
  cleanup()
  released.mockReturnValue(true)
  useAppStore.setState({ runtimeEnvironments: [] })
  setHostStatus(null)
})

it('sets hostUpdate only when released, listed remote server, and switch capability is unsupported', () => {
  setHostStatus([])
  const { result } = renderOptions({ kind: 'environment', environmentId: ENV_ID })
  expect(result.current.optionSurface.hostUpdate).toEqual({ host: 'Mac Mini' })
})

it('omits hostUpdate when switching is unreleased', () => {
  released.mockReturnValue(false)
  setHostStatus([])
  const { result } = renderOptions({ kind: 'environment', environmentId: ENV_ID })
  expect(result.current.optionSurface.hostUpdate).toBeUndefined()
})

it('omits hostUpdate for local chats', () => {
  setHostStatus([])
  const { result } = renderOptions({ kind: 'local' })
  expect(result.current.optionSurface.hostUpdate).toBeUndefined()
})

it('omits hostUpdate when host capability state is unknown or supported', () => {
  setHostStatus(null)
  const { result, rerender } = renderOptions({ kind: 'environment', environmentId: ENV_ID })
  expect(result.current.optionSurface.hostUpdate).toBeUndefined()

  act(() => {
    setHostStatus([AGENT_SESSION_SWITCH_PROVIDER_CAPABILITY])
  })
  rerender()
  expect(result.current.optionSurface.hostUpdate).toBeUndefined()
})

it('omits hostUpdate for unlisted WSL/VM environments', () => {
  useAppStore.setState({
    runtimeEnvironments: [remoteEnv({ source: 'ephemeral-vm' })]
  })
  setHostStatus([])
  const { result, rerender } = renderOptions({ kind: 'environment', environmentId: ENV_ID })
  expect(result.current.optionSurface.hostUpdate).toBeUndefined()

  act(() => {
    useAppStore.setState({
      runtimeEnvironments: [
        remoteEnv({
          orcadDeployment: { kind: 'wsl', distro: 'Ubuntu', localPort: 1, remotePort: 1 }
        })
      ]
    })
  })
  rerender()
  expect(result.current.optionSurface.hostUpdate).toBeUndefined()
})

it('freezes hostUpdate inside a retained view without reacting to live store updates', () => {
  setHostStatus([])
  const frozenState = useAppStore.getState()
  const retainedStore: AppStateView = create<AppState>(() => frozenState)
  const { result } = renderHook(
    () =>
      useStructuredAgentSessionOptions({
        agent: 'claude',
        sessionId: 'session-1',
        target: { kind: 'environment', environmentId: ENV_ID },
        transportEnabled: false,
        isVisible: false,
        providerVisible: false,
        fence: null,
        turnId: null,
        unloadedTurnRevisions: undefined,
        mutate: async () => null
      }),
    {
      wrapper: ({ children }) => (
        <AppStateViewContext.Provider value={retainedStore}>
          {children}
        </AppStateViewContext.Provider>
      )
    }
  )
  expect(result.current.optionSurface.hostUpdate).toEqual({ host: 'Mac Mini' })
  act(() => {
    useAppStore.setState({ runtimeEnvironments: [remoteEnv({ name: 'Renamed' })] })
  })
  expect(result.current.optionSurface.hostUpdate).toEqual({ host: 'Mac Mini' })
})

it('only subscribes to the app store when released, remote, and switch capability is unsupported', () => {
  const subscribeSpy = vi.spyOn(useAppStore, 'subscribe')
  try {
    released.mockReturnValue(false)
    setHostStatus([])
    subscribeSpy.mockClear()
    const unreleased = renderOptions({ kind: 'environment', environmentId: ENV_ID })
    const unreleasedCalls = subscribeSpy.mock.calls.length
    unreleased.unmount()

    released.mockReturnValue(true)
    subscribeSpy.mockClear()
    const local = renderOptions({ kind: 'local' })
    const localCalls = subscribeSpy.mock.calls.length
    local.unmount()

    setHostStatus([AGENT_SESSION_SWITCH_PROVIDER_CAPABILITY])
    subscribeSpy.mockClear()
    const supported = renderOptions({ kind: 'environment', environmentId: ENV_ID })
    const supportedCalls = subscribeSpy.mock.calls.length
    supported.unmount()

    setHostStatus([])
    subscribeSpy.mockClear()
    const unsupported = renderOptions({ kind: 'environment', environmentId: ENV_ID })
    const unsupportedCalls = subscribeSpy.mock.calls.length
    unsupported.unmount()

    expect(localCalls).toBe(0)
    expect(supportedCalls).toBe(unreleasedCalls)
    expect(unsupportedCalls).toBe(unreleasedCalls + 1)
  } finally {
    subscribeSpy.mockRestore()
  }
})
