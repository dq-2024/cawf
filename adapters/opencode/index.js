import { Plugin } from '@opencode/plugin';
import { register } from '../../../.workflow/adapters/opencode/register.mjs';

export default Plugin.define({ id: 'cawf', setup: register });
