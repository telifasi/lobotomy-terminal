const PANEL_ID = 'lobotomy-terminal-panel'
const BUTTON_ID = 'lobotomy-terminal-btn'
const MENU_ENTRY_ID = 'lobotomy-terminal-menu-entry'
const SETTINGS_PANEL_ID = 'lobotomy-terminal-settings-panel'
const SETTINGS_KEY = 'lobotomy-terminal-settings'
const EXTENSION_DIR = '/scripts/extensions/third-party/lobotomy-terminal'
const FRAME_SRC = `${EXTENSION_DIR}/ui/vue/index.html`
const REPO_MANIFEST_URL =
  'https://raw.githubusercontent.com/telifasi/lobotomy-terminal/main/manifest.json'
const UPDATE_CHECK_KEY = 'lobotomy-terminal-update-check'
const UPDATE_NOTIFIED_KEY = 'lobotomy-terminal-update-notified'
const UPDATE_INTERVAL = 6 * 60 * 60 * 1000
const CARD_NAME = '脑叶公司'

const DEFAULT_SETTINGS = {
  mode: 'full',
  width: 1200,
  height: 800,
  theme: 'yellow',
}

const THEME_COLORS = {
  yellow: '#f5c211',
  cyan: '#5fd0e6',
  red: '#ff5555',
}

let settings = { ...DEFAULT_SETTINGS }

export async function init() {
  loadSettings()
  mountButton()
  mountMenuEntry()
  mountPanel()
  mountSettingsPanel()
  mountSettingsBlock()
  applySettings()
  updateVisibility()

  const context = SillyTavern.getContext()
  context.eventSource.on(context.event_types.CHAT_CHANGED, updateVisibility)

  exposeBridge().catch((error) => {
    console.error('[Lobotomy Terminal] bridge failed', error)
  })

  checkForUpdate().then((info) => {
    if (info?.hasUpdate) notifyUpdate()
  })

  console.log('[Lobotomy Terminal] activated')
}

let sending = false

async function exposeBridge() {
  console.log('[Lobotomy Terminal] bridge: loading /script.js')
  const { Generate, sendMessageAsUser } = await import('/script.js')
  console.log(
    '[Lobotomy Terminal] bridge: loaded',
    typeof Generate,
    typeof sendMessageAsUser,
  )

  window.lobotomyTerminal = {
    send: async (text) => {
      const trimmed = String(text || '').trim()
      if (!trimmed) return
      if (sending) throw new Error('正在生成中，请稍候')

      sending = true
      try {
        await sendMessageAsUser(trimmed)
        await Generate('normal')
      } finally {
        sending = false
      }
    },
  }

  console.log('[Lobotomy Terminal] bridge: exposed')
}

function loadSettings() {
  try {
    settings = {
      ...DEFAULT_SETTINGS,
      ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'),
    }
  } catch {
    settings = { ...DEFAULT_SETTINGS }
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

function currentCharacter() {
  const context = SillyTavern.getContext()
  const index = Number(context.characterId)
  if (!Number.isInteger(index) || index < 0) return null
  return context.characters?.[index] || null
}

function isLobotomyCard(character) {
  if (!character) return false
  return (
    character.data?.extensions?.lobotomy_terminal === true ||
    character.name === CARD_NAME
  )
}

function updateVisibility() {
  const visible = isLobotomyCard(currentCharacter())

  document.getElementById(BUTTON_ID)?.classList.toggle('lt-hidden', !visible)
  document.getElementById(MENU_ENTRY_ID)?.classList.toggle('lt-hidden', !visible)

  if (!visible) {
    document.getElementById(PANEL_ID)?.classList.add('lt-hidden')
    document.getElementById(SETTINGS_PANEL_ID)?.classList.add('lt-hidden')
    notifyPanel(false)
  }
}

function notifyPanel(visible) {
  const frame = document.getElementById('lobotomy-terminal-frame')
  frame?.contentWindow?.postMessage(
    { type: 'lobotomy:panel', visible, mode: settings.mode },
    '*',
  )
}

let updateInfo = { local: '', remote: '', hasUpdate: false }

function compareVersion(a, b) {
  const left = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0)
  const right = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0)

  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const x = left[i] || 0
    const y = right[i] || 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

async function fetchManifest(url) {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(`manifest ${response.status}`)
  return response.json()
}

async function checkForUpdate(force = false) {
  const now = Date.now()

  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(UPDATE_CHECK_KEY) || 'null')
      if (cached?.info && now - cached.checkedAt < UPDATE_INTERVAL) {
        updateInfo = cached.info
        renderUpdateInfo()
        return updateInfo
      }
    } catch {
      // 忽略损坏的缓存
    }
  }

  try {
    const [local, remote] = await Promise.all([
      fetchManifest(`${EXTENSION_DIR}/manifest.json?t=${now}`),
      fetchManifest(`${REPO_MANIFEST_URL}?t=${now}`),
    ])

    updateInfo = {
      local: local.version || '0.0.0',
      remote: remote.version || '0.0.0',
      hasUpdate: compareVersion(remote.version, local.version) > 0,
    }
    localStorage.setItem(
      UPDATE_CHECK_KEY,
      JSON.stringify({ checkedAt: now, info: updateInfo }),
    )
  } catch (error) {
    console.warn('[Lobotomy Terminal] update check failed', error)
  }

  renderUpdateInfo()
  return updateInfo
}

function renderUpdateInfo() {
  const status = !updateInfo.local
    ? '版本检查中…'
    : updateInfo.hasUpdate
      ? `发现新版本 ${updateInfo.remote}`
      : '已是最新'

  document.querySelectorAll('.lt-update-status').forEach((element) => {
    element.textContent = status
  })
  document.querySelectorAll('.lt-version-local').forEach((element) => {
    element.textContent = updateInfo.local || '—'
  })
  document.querySelectorAll('.lt-update-row').forEach((element) => {
    element.classList.toggle('has-update', Boolean(updateInfo.hasUpdate))
  })
  document.querySelectorAll('.lt-update-badge').forEach((element) => {
    element.classList.toggle('lt-hidden', !updateInfo.hasUpdate)
  })
}

function notifyUpdate() {
  if (!updateInfo.hasUpdate) return

  const notified = localStorage.getItem(UPDATE_NOTIFIED_KEY)
  if (notified === updateInfo.remote) return
  localStorage.setItem(UPDATE_NOTIFIED_KEY, updateInfo.remote)

  const message = `新版本 ${updateInfo.remote} 已发布（当前 ${updateInfo.local}），请到酒馆扩展页点 Update 更新。`
  if (window.toastr?.info) {
    window.toastr.info(message, '脑叶公司终端')
  } else {
    console.info('[Lobotomy Terminal]', message)
  }
}

function mountButton() {
  if (document.getElementById(BUTTON_ID)) return

  const button = document.createElement('button')
  button.id = BUTTON_ID
  button.type = 'button'
  button.className = 'lt-open-btn lt-hidden'
  button.textContent = '脑叶公司终端'
  button.addEventListener('click', togglePanel)

  const anchor =
    document.getElementById('rightSendForm') ||
    document.getElementById('send_but')

  if (anchor?.parentElement) {
    anchor.parentElement.insertBefore(button, anchor)
  } else {
    document.body.appendChild(button)
  }
}

function mountMenuEntry() {
  const menu = document.getElementById('extensionsMenu')
  if (!menu) {
    setTimeout(mountMenuEntry, 500)
    return
  }
  if (document.getElementById(MENU_ENTRY_ID)) return

  let container = document.getElementById('lobotomy_wand_container')
  if (!container) {
    container = document.createElement('div')
    container.id = 'lobotomy_wand_container'
    container.className = 'extension_container'
    menu.appendChild(container)
  }

  const item = document.createElement('div')
  item.id = MENU_ENTRY_ID
  item.className = 'list-group-item flex-container flexGap5 lt-hidden'
  item.innerHTML = '<div class="fa-solid fa-terminal"></div><span>脑叶公司终端设置</span>'
  item.addEventListener('click', openSettings)

  container.appendChild(item)
}

function makeDraggable(panel) {
  let dragging = false
  let startX = 0
  let startY = 0
  let startLeft = 0
  let startTop = 0

  panel.addEventListener('mousedown', (event) => {
    if (!panel.classList.contains('lt-windowed')) return
    if (!event.target.closest('.lt-drag-handle')) return

    event.preventDefault()
    dragging = true

    const rect = panel.getBoundingClientRect()
    startX = event.clientX
    startY = event.clientY
    startLeft = rect.left
    startTop = rect.top

    panel.style.right = 'auto'
    panel.style.bottom = 'auto'
    panel.style.transform = 'none'
    panel.style.left = `${startLeft}px`
    panel.style.top = `${startTop}px`
  })

  window.addEventListener('mousemove', (event) => {
    if (!dragging) return

    panel.style.left = `${startLeft + event.clientX - startX}px`
    panel.style.top = `${startTop + event.clientY - startY}px`
  })

  window.addEventListener('mouseup', () => {
    dragging = false
  })
}

window.addEventListener('message', (event) => {
  if (event.data?.type === 'lobotomy:close') {
    document.getElementById(PANEL_ID)?.classList.add('lt-hidden')
    notifyPanel(false)
  }

  if (event.data?.type === 'lobotomy:mode') {
    settings.mode = event.data.mode === 'windowed' ? 'windowed' : 'full'
    saveSettings()
    applySettings()
    notifyPanel(true)
  }
})

function mountPanel() {
  if (document.getElementById(PANEL_ID)) return

  const panel = document.createElement('div')
  panel.id = PANEL_ID
  panel.className = 'lt-panel lt-hidden'
  panel.innerHTML = `
    <div class="lt-header">
      <span class="lt-drag-handle" title="拖动窗口">✥</span>
      <span class="lt-update-badge lt-hidden" title="有新版本，请到扩展页更新">NEW</span>
      <button type="button" class="lt-close" aria-label="关闭">×</button>
    </div>
    <iframe id="lobotomy-terminal-frame" src="${FRAME_SRC}" title="脑叶公司终端"></iframe>
  `
  document.body.appendChild(panel)
  makeDraggable(panel)

  panel.querySelector('.lt-close').addEventListener('click', () => {
    panel.classList.add('lt-hidden')
    notifyPanel(false)
  })

  panel.querySelector('iframe').addEventListener('load', () => {
    notifyPanel(!panel.classList.contains('lt-hidden'))
  })
}

function mountSettingsPanel() {
  if (document.getElementById(SETTINGS_PANEL_ID)) return

  const panel = document.createElement('div')
  panel.id = SETTINGS_PANEL_ID
  panel.className = 'lt-settings-panel lt-hidden'
  panel.innerHTML = `
    <div class="lt-settings-head">
      <b>脑叶公司终端 · 设置</b>
      <button type="button" class="lt-settings-close" aria-label="关闭">×</button>
    </div>
    <p class="lt-settings-note">显示模式（测试版）</p>
    <div class="lt-mode-row">
      <button type="button" data-mode="full">全屏</button>
      <button type="button" data-mode="windowed">窗口</button>
    </div>
    <p class="lt-version-row lt-update-row">
      <span>当前版本 <b class="lt-version-local">—</b></span>
      <span class="lt-update-status">版本检查中…</span>
    </p>
    <button type="button" class="lt-check-update">检查更新</button>
  `
  document.body.appendChild(panel)

  panel.querySelector('.lt-settings-close').addEventListener('click', closeSettings)
  panel.querySelectorAll('[data-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      settings.mode = button.dataset.mode
      saveSettings()
      applySettings()
      closeSettings()
    })
  })
  panel.querySelector('.lt-check-update')?.addEventListener('click', () => {
    checkForUpdate(true)
  })
}

function openSettings() {
  window.jQuery?.('#extensionsMenu').fadeOut(150)
  document.getElementById(PANEL_ID)?.classList.add('lt-hidden')
  checkForUpdate(true)

  const panel = document.getElementById(SETTINGS_PANEL_ID)
  if (!panel) return
  panel.classList.remove('lt-hidden')
}

function closeSettings() {
  document.getElementById(SETTINGS_PANEL_ID)?.classList.add('lt-hidden')
}

function applySettings() {
  const panel = document.getElementById(PANEL_ID)
  const color = THEME_COLORS[settings.theme] || THEME_COLORS.yellow
  document.documentElement.style.setProperty('--lt-accent', color)

  if (!panel) return

  if (settings.mode === 'windowed') {
    panel.style.inset = 'auto'
    panel.style.right = 'auto'
    panel.style.bottom = 'auto'
    panel.style.left = '50%'
    panel.style.top = '55px'
    panel.style.transform = 'translateX(-50%)'
    panel.style.width = `${settings.width}px`
    panel.style.height = `${settings.height}px`
    panel.classList.add('lt-windowed')
  } else {
    panel.style.inset = '0'
    panel.style.right = ''
    panel.style.bottom = ''
    panel.style.transform = 'none'
    panel.style.width = '100vw'
    panel.style.height = '100vh'
    panel.classList.remove('lt-windowed')
  }
}

function togglePanel() {
  const panel = document.getElementById(PANEL_ID)
  if (!panel) return

  const opening = panel.classList.contains('lt-hidden')
  applySettings()
  panel.classList.toggle('lt-hidden')
  notifyPanel(opening)

  if (opening) {
    const frame = document.getElementById('lobotomy-terminal-frame')
    setTimeout(() => {
      frame?.contentWindow?.postMessage({ type: 'lobotomy:refresh' }, '*')
    }, 200)
  }
}

function mountSettingsBlock() {
  const container = document.getElementById('extensions_settings')
  if (!container) {
    setTimeout(mountSettingsBlock, 500)
    return
  }
  if (document.getElementById('lobotomy-terminal-settings')) return

  const block = document.createElement('div')
  block.id = 'lobotomy-terminal-settings'
  block.className = 'inline-drawer'
  block.innerHTML = `
    <div class="inline-drawer-toggle inline-drawer-header">
      <b>脑叶公司终端</b>
      <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content">
      <p class="lt-settings-hint">仅当加载「脑叶公司」角色卡时，输入框旁会出现入口按钮。点击魔杖菜单里的「脑叶公司终端设置」可以调整全屏 / 窗口尺寸和主题色。</p>
      <p class="lt-version-row lt-update-row">
        当前版本 <b class="lt-version-local">—</b> ·
        <span class="lt-update-status">版本检查中…</span>
      </p>
    </div>
  `

  container.appendChild(block)
}
