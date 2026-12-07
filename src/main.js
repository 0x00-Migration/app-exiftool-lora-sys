import { translate } from './i18n.js'
import { mount } from './frontend/app.js'
import { registerActions } from './frontend/actions.js'

translate()
mount()
// Actions are the 总管 entry point: if registration fails, say so instead of
// leaving the app running with silently missing actions.
const actionsReady = await registerActions()
if (!actionsReady) console.error('ExifTool actions did not register')
