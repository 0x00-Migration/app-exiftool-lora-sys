import { translate } from './i18n.js'
import { mount } from './frontend/app.js'
import { registerActions } from './frontend/actions.js'

translate()
mount()
registerActions()
