import type { Component } from 'vue';
import { defineComponent, h } from 'vue';
import { createI18n } from 'vue-i18n';

// The core app strings the extension calls, copied from CairnCMS's en-US messages
const CORE_MESSAGES = {
	no_file_selected: 'No File Selected',
	deselect: 'Deselect',
	download: 'Download',
	edit: 'Edit',
	errors: {
		UNKNOWN: 'Unexpected Error',
		FORBIDDEN: 'Forbidden',
		INVALID_PAYLOAD: 'Invalid payload',
		UNSUPPORTED_MEDIA_TYPE: 'Unsupported media type',
		ITEM_NOT_FOUND: 'Item not found',
	},
};

/**
 * One shared i18n instance for component tests. The extension merges its messages into the app's
 * instance once per module, so every test must see the same instance.
 */
export const i18n = createI18n({
	legacy: false,
	locale: 'en-US',
	fallbackLocale: 'en-US',
	missingWarn: false,
	fallbackWarn: false,
	messages: { 'en-US': CORE_MESSAGES },
});

function stub(name: string, props: string[] = [], emits: string[] = [], tag = 'div'): Component {
	return defineComponent({
		name,
		props,
		emits,
		setup(_props, { slots, emit }) {
			return () =>
				h(tag, { class: `stub-${name}`, onClick: emits.includes('click') ? () => emit('click') : undefined }, [
					slots.activator?.({}),
					slots.prepend?.(),
					slots.default?.(),
					slots.append?.(),
				]);
		},
	});
}

export const coreComponents: Record<string, Component> = {
	'v-input': stub('v-input', ['modelValue', 'disabled', 'placeholder'], ['update:modelValue']),
	'v-textarea': stub('v-textarea', ['modelValue', 'disabled', 'placeholder'], ['update:modelValue']),
	'v-button': stub(
		'v-button',
		['disabled', 'icon', 'rounded', 'secondary', 'small', 'xSmall', 'href'],
		['click'],
		'button'
	),
	'v-icon': stub('v-icon', ['name', 'small', 'large']),
	'v-chip': stub('v-chip', ['outlined', 'small', 'label']),
	'v-menu': stub('v-menu', ['trigger', 'delay', 'showArrow']),
	'v-notice': stub('v-notice', ['type', 'icon', 'center']),
	'v-divider': stub('v-divider'),
	'v-skeleton-loader': stub('v-skeleton-loader', ['type']),
	'v-select': stub('v-select', ['modelValue', 'items', 'disabled', 'placeholder'], ['update:modelValue']),
	'v-form': stub('v-form', ['fields', 'modelValue', 'initialValues', 'disabled'], ['update:modelValue']),
	'v-upload': stub('v-upload', ['fromLibrary', 'fromUrl', 'folder'], ['input']),
	'v-image': stub('v-image', ['src'], ['error'], 'img'),
	'drawer-item': stub(
		'drawer-item',
		['active', 'disabled', 'collection', 'primaryKey', 'edits'],
		['update:active', 'input']
	),
	'interface-boolean': stub('interface-boolean', ['value', 'label', 'disabled'], ['input']),
};

export const globalMountOptions = {
	plugins: [i18n],
	components: coreComponents,
	directives: { tooltip: {} },
};
