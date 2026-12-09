// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { globalMountOptions } from '../../testing';

const { api } = vi.hoisted(() => ({ api: { get: vi.fn() } }));

vi.mock('@cairncms/extensions-sdk', () => ({
	useApi: () => api,
	useStores: () => ({
		useRelationsStore: () => ({
			getRelationsForField: (collection: string, field: string) =>
				collection === 'product_pages' && field === 'product'
					? [{ collection: 'product_pages', field: 'product', related_collection: 'products' }]
					: [],
		}),
		useFieldsStore: () => ({
			getPrimaryKeyFieldForCollection: () => ({ field: 'id' }),
			getField: (_collection: string, field: string) => (field === 'title' ? { type: 'string' } : null),
		}),
	}),
}));

import MetaDescriptionField from './MetaDescriptionField.vue';
import TitleField from './TitleField.vue';

function mountField(
	component: typeof TitleField | typeof MetaDescriptionField,
	props: Record<string, unknown>,
	values: Record<string, unknown>
) {
	return mount(component as typeof TitleField, {
		props: { collection: 'product_pages', modelValue: '', ...props } as any,
		global: { ...globalMountOptions, provide: { values: ref(values) } },
	});
}

beforeEach(() => {
	api.get.mockReset();
});

describe('generate from template', () => {
	it('fills the title from a related field, only after the button is clicked', async () => {
		api.get.mockResolvedValue({ data: { data: [{ title: 'Trail Pack' }] } });

		const wrapper = mountField(
			TitleField,
			{ modelValue: 'Saved override', template: '{{product.title}} | Example Shop' },
			{ product: 42 }
		);

		await flushPromises();
		expect(api.get).not.toHaveBeenCalled();
		expect(wrapper.emitted('update:modelValue')).toBeUndefined();

		await wrapper.find('.template-button').trigger('click');
		await flushPromises();

		expect(wrapper.emitted('update:modelValue')).toEqual([['Trail Pack | Example Shop']]);
	});

	it('strips HTML and decodes entities from a description source', async () => {
		const wrapper = mountField(
			MetaDescriptionField,
			{ template: '{{long_description}}' },
			{ long_description: '<p>Caf&eacute; <a href="/x">gear</a> &amp; more</p><p>Second</p>' }
		);

		await wrapper.find('.template-button').trigger('click');
		await flushPromises();

		expect(wrapper.emitted('update:modelValue')).toEqual([['Café gear & more Second']]);
	});

	it('renders an empty result from a null source', async () => {
		const wrapper = mountField(MetaDescriptionField, { template: '{{long_description}}' }, { long_description: null });

		await wrapper.find('.template-button').trigger('click');
		await flushPromises();

		expect(wrapper.emitted('update:modelValue')).toEqual([['']]);
	});

	it('drops a result that arrives after the editor typed', async () => {
		let resolve!: (value: unknown) => void;
		api.get.mockImplementation(() => new Promise((done) => (resolve = done)));

		const wrapper = mountField(TitleField, { template: '{{product.title}}' }, { product: 42 });

		await wrapper.find('.template-button').trigger('click');
		await wrapper.setProps({ modelValue: 'Typed while waiting' });

		resolve({ data: { data: [{ title: 'Trail Pack' }] } });
		await flushPromises();

		expect(wrapper.emitted('update:modelValue')).toBeUndefined();
	});

	it('hides the button without a template or when disabled', () => {
		expect(mountField(TitleField, {}, {}).find('.template-button').exists()).toBe(false);

		expect(
			mountField(TitleField, { template: '{{title}}', disabled: true }, {}).find('.template-button').exists()
		).toBe(false);
	});
});
