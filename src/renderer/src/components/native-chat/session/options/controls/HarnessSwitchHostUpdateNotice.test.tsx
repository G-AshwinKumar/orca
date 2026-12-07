// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { create } from 'zustand'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { AppStateViewContext, type AppStateView } from '@/store/retained-views/app-state-view'
import type {
  SessionOptionDescriptor,
  SessionOptionsSurface
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import type { PublicKnownRuntimeEnvironment } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { NativeChatPaneLifetime } from '../../../pane/ownership/native-chat-pane-lifetime'
import { TooltipProvider } from '../../../../ui/tooltip'
import { NativeChatSessionOptionPickers } from './NativeChatSessionOptionPickers'
import { HarnessSwitchHostUpdateNotice } from './HarnessSwitchHostUpdateNotice'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'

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

const LIVE: SessionOptionDescriptor[] = [
  {
    id: 'model',
    category: 'model',
    label: 'Model',
    transport: 'agent-session',
    settable: true,
    valueSource: 'reported',
    kind: {
      type: 'select',
      currentValue: 'Opus',
      choices: [
        { value: 'Opus', label: 'Opus' },
        { value: 'Sonnet', label: 'Sonnet' }
      ]
    }
  }
]

function makeSurface(hostUpdate?: { environmentId: string }): SessionOptionsSurface {
  return {
    ...(hostUpdate ? { hostUpdate } : {}),
    getSnapshot: () => LIVE,
    subscribe: () => () => {},
    setOption: async () => ({ snapshot: LIVE }),
    invokeAction: async () => ({ snapshot: LIVE })
  }
}

beforeEach(() => {
  released.mockReturnValue(true)
  useAppStore.setState({
    runtimeEnvironments: [remoteEnv()],
    remoteServerUpdateDialogOpen: false
  })
})

afterEach(() => {
  cleanup()
  useAppStore.setState({
    runtimeEnvironments: [],
    remoteServerUpdateDialogOpen: false
  })
})

it('closes the popover and opens the remote server update dialog without stealing focus back', async () => {
  const focusComposer = vi.fn()
  render(
    <NativeChatPaneLifetime isVisible shown conversationKey="chat">
      <TooltipProvider>
        <NativeChatSessionOptionPickers
          surface={makeSurface({ environmentId: ENV_ID })}
          snapshot={LIVE}
          isWorking={false}
          focusComposer={focusComposer}
        />
      </TooltipProvider>
    </NativeChatPaneLifetime>
  )

  const trigger = screen.getByRole('button', { name: 'Model Opus' })
  trigger.focus()
  await act(async () => {
    fireEvent.click(trigger)
  })

  const status = screen.getByRole('status')
  expect(status.textContent).toContain('Mac Mini')

  const updateButton = screen.getByRole('button', { name: 'Update' })
  vi.useFakeTimers()
  try {
    await act(async () => {
      fireEvent.click(updateButton)
      await vi.runAllTimersAsync()
    })
  } finally {
    vi.useRealTimers()
  }

  expect(useAppStore.getState().remoteServerUpdateDialogOpen).toBe(true)
  expect(screen.queryByRole('status')).toBeNull()
  expect(focusComposer).not.toHaveBeenCalled()
  expect(document.activeElement).not.toBe(trigger)
})

it('does not leave a stale pick focus-return after picking an option and clicking Update', async () => {
  const focusComposer = vi.fn()
  render(
    <NativeChatPaneLifetime isVisible shown conversationKey="chat">
      <TooltipProvider>
        <NativeChatSessionOptionPickers
          surface={makeSurface({ environmentId: ENV_ID })}
          snapshot={LIVE}
          isWorking={false}
          focusComposer={focusComposer}
        />
      </TooltipProvider>
    </NativeChatPaneLifetime>
  )

  const trigger = screen.getByRole('button', { name: 'Model Opus' })
  await act(async () => {
    fireEvent.click(trigger)
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('option', { name: 'Sonnet' }))
  })

  vi.useFakeTimers()
  try {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Update' }))
      await vi.runAllTimersAsync()
    })
    expect(focusComposer).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(trigger)
    })
    const status = screen.getByRole('status')
    await act(async () => {
      fireEvent.keyDown(status, { key: 'Escape' })
      await vi.runAllTimersAsync()
    })
  } finally {
    vi.useRealTimers()
  }

  expect(focusComposer).not.toHaveBeenCalled()
})

it('does not render the host update footer in the multi-agent switcher branch', () => {
  const harnessSwitch: NativeChatHarnessSwitchControl = {
    activeAgent: 'claude',
    selectedAgent: 'claude',
    pendingSwitch: null,
    switching: false,
    entries: [],
    switchTo: async () => true
  }
  render(
    <NativeChatPaneLifetime isVisible shown conversationKey="chat">
      <TooltipProvider>
        <NativeChatSessionOptionPickers
          surface={makeSurface({ environmentId: ENV_ID })}
          snapshot={LIVE}
          isWorking={false}
          harnessSwitch={harnessSwitch}
          defaultOpen
        />
      </TooltipProvider>
    </NativeChatPaneLifetime>
  )

  expect(screen.queryByRole('button', { name: 'Update' })).toBeNull()
})

it('omits the notice for unlisted WSL/VM hosts and falls back when unnamed', () => {
  useAppStore.setState({ runtimeEnvironments: [remoteEnv({ source: 'ephemeral-vm' })] })
  const { rerender } = render(
    <HarnessSwitchHostUpdateNotice environmentId={ENV_ID} onUpdate={() => {}} />
  )
  expect(screen.queryByRole('status')).toBeNull()

  act(() => {
    useAppStore.setState({
      runtimeEnvironments: [
        remoteEnv({
          orcadDeployment: { kind: 'wsl', distro: 'Ubuntu', localPort: 1, remotePort: 1 }
        })
      ]
    })
  })
  rerender(<HarnessSwitchHostUpdateNotice environmentId={ENV_ID} onUpdate={() => {}} />)
  expect(screen.queryByRole('status')).toBeNull()

  act(() => {
    useAppStore.setState({ runtimeEnvironments: [remoteEnv({ name: ENV_ID })] })
  })
  rerender(<HarnessSwitchHostUpdateNotice environmentId={ENV_ID} onUpdate={() => {}} />)
  expect(screen.getByRole('status').textContent).toContain('the remote server')
})

it('freezes the host label inside a retained view without reacting to live store updates', () => {
  const frozenState = useAppStore.getState()
  const retainedStore: AppStateView = create<AppState>(() => frozenState)
  render(
    <AppStateViewContext.Provider value={retainedStore}>
      <HarnessSwitchHostUpdateNotice environmentId={ENV_ID} onUpdate={() => {}} />
    </AppStateViewContext.Provider>
  )
  expect(screen.getByRole('status').textContent).toContain('Mac Mini')

  act(() => {
    useAppStore.setState({ runtimeEnvironments: [remoteEnv({ name: 'Renamed' })] })
  })
  expect(screen.getByRole('status').textContent).toContain('Mac Mini')
})
