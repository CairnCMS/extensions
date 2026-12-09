// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { globalMountOptions } from '../testing';

vi.mock('@cairncms/extensions-sdk', () => ({
	useApi: () => ({ get: vi.fn() }),
	useStores: () => ({
		useRelationsStore: () => ({
			getRelationsForCollection: () => [
				{ collection: 'pages_translations', field: 'pages_id', meta: { one_field: 'translations' } },
			],
		}),
		useServerStore: () => ({ info: { project: { project_name: 'Example' } } }),
	}),
}));

import Display from './display.vue';

const IDEAL = { title: 'x'.repeat(50), meta_description: 'x'.repeat(140) };

function mountDisplay(props: Record<string, unknown>) {
	return mount(Display, {
		props: { collection: 'pages', field: 'seo', interfaceOptions: null, value: {}, ...props } as any,
		global: globalMountOptions,
	});
}

function chipIcon(wrapper: ReturnType<typeof mountDisplay>) {
	return wrapper.findAllComponents({ name: 'v-icon' })[0]!;
}

describe('SEO display', () => {
	it.each([
		['success', IDEAL],
		['warning', { ...IDEAL, title: 'Short' }],
		['error', { meta_description: 'Only a description' }],
		['neutral', { no_index: true }],
	])('shows a %s status', (color, value) => {
		expect(chipIcon(mountDisplay({ value })).classes()).toContain(color);
	});

	it('renders when the interface options were never saved', () => {
		const wrapper = mountDisplay({ value: IDEAL, interfaceOptions: null });
		expect(chipIcon(wrapper).classes()).toContain('success');
	});

	it('counts missing required custom fields from saved options', () => {
		const wrapper = mountDisplay({
			value: { ...IDEAL, additional_fields: {} },
			interfaceOptions: { additionalFields: [{ field: 'canonical', required: true }] },
		});

		expect(chipIcon(wrapper).classes()).toContain('error');
		expect(wrapper.text()).toContain('1 required');
	});

	it.each([[[]], [[IDEAL]], [[IDEAL, { title: '' }]]])(
		'shows a neutral hint instead of a status for the list %j',
		(value) => {
			const wrapper = mountDisplay({ value, collection: 'pages_translations', field: 'translations.seo' });

			expect(chipIcon(wrapper).classes()).toContain('neutral');
			expect(wrapper.text()).toContain('set the display of translations to Translations, with template {{seo}}');
			expect(wrapper.find('.seo-status').exists()).toBe(false);
		}
	);
});
