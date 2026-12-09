// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { globalMountOptions } from '../testing';

const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), patch: vi.fn() } }));

vi.mock('@cairncms/extensions-sdk', () => ({
	useApi: () => api,
	useStores: () => ({
		useRelationsStore: () => ({ getRelationsForField: () => [], getRelationsForCollection: () => [] }),
		useFieldsStore: () => ({ getPrimaryKeyFieldForCollection: () => null, getField: () => null }),
		useServerStore: () => ({ info: { project: { project_name: 'Example' } } }),
		useCollectionsStore: () => ({ getCollection: () => ({ collection: 'directus_files' }) }),
		usePermissionsStore: () => ({ hasPermission: () => true }),
		useNotificationsStore: () => ({ add: vi.fn() }),
	}),
}));

import Interface from './interface.vue';

const WITHOUT_SITEMAP = {
	title: 'Pack Frames',
	meta_description: 'Frames for every pack.',
	og_image: '869ee578-69c6-4ad9-a067-149d8e44c192.jpg',
};

const EXPLICIT_FALSE_FLAGS = {
	no_index: false,
	no_follow: false,
	title: 'Home',
	meta_description: 'Welcome.',
	og_image: '4c84a1e9-2f1c-4cf7-bb91-28bfb505ccad.jpg',
};

const WITHOUT_PRIORITY = { title: 'Post', meta_description: 'A post.', sitemap: { change_frequency: 'monthly' } };

const STRING_PRIORITY = {
	title: 'Post',
	meta_description: 'A post.',
	sitemap: { priority: '0.8', change_frequency: 'weekly' },
};

const NUMERIC_PRIORITY = {
	title: 'Post',
	meta_description: 'A post.',
	sitemap: { priority: 0.5, change_frequency: 'weekly' },
};

const UNKNOWN_KEY = {
	title: 'Legacy',
	meta_description: 'Old.',
	translations: [{ language: 'en-US', title: 'Legacy' }],
};

function mountInterface(props: Record<string, unknown> = {}) {
	return mount(Interface, {
		props: { collection: 'categories', field: 'seo', values: {}, value: null, ...props },
		global: { ...globalMountOptions, provide: { values: ref({}) } },
	});
}

function lastEmitted(wrapper: ReturnType<typeof mountInterface>) {
	const events = wrapper.emitted('input');
	return events?.[events.length - 1]?.[0];
}

async function openTab(wrapper: ReturnType<typeof mountInterface>, label: string) {
	const tab = wrapper.findAll('[role="tab"]').find((candidate) => candidate.text().includes(label));
	await tab!.trigger('click');
}

beforeEach(() => {
	api.get.mockReset();
	api.get.mockResolvedValue({ data: { data: { id: 'x', type: 'image/png' } } });
});

describe('opening an item', () => {
	it.each([
		['null', null],
		['an empty object', {}],
		['a value without sitemap', WITHOUT_SITEMAP],
		['explicit false flags', EXPLICIT_FALSE_FLAGS],
		['a numeric priority', NUMERIC_PRIORITY],
	])('emits nothing on mount for %s', async (_label, value) => {
		const wrapper = mountInterface({ value, showSitemap: true, showSearchControls: true });
		await nextTick();
		expect(wrapper.emitted('input')).toBeUndefined();
	});

	it('emits nothing when a new value arrives from outside', async () => {
		const wrapper = mountInterface({ value: WITHOUT_SITEMAP });
		await wrapper.setProps({ value: STRING_PRIORITY });
		await wrapper.setProps({ value: null });
		expect(wrapper.emitted('input')).toBeUndefined();
	});
});

describe('editing one key', () => {
	it('changes only the title and keeps every other stored key as stored', async () => {
		const wrapper = mountInterface({ value: WITHOUT_SITEMAP });
		wrapper.findAllComponents({ name: 'v-input' })[0]!.vm.$emit('update:modelValue', 'Pack Frames | Shop');

		expect(lastEmitted(wrapper)).toEqual({ ...WITHOUT_SITEMAP, title: 'Pack Frames | Shop' });
	});

	it('keeps explicit false flags false and leaves absent flags absent', async () => {
		const withFlags = mountInterface({ value: EXPLICIT_FALSE_FLAGS });
		withFlags.findAllComponents({ name: 'v-input' })[0]!.vm.$emit('update:modelValue', 'Home page');
		expect(lastEmitted(withFlags)).toEqual({ ...EXPLICIT_FALSE_FLAGS, title: 'Home page' });

		const withoutFlags = mountInterface({ value: WITHOUT_SITEMAP });
		withoutFlags.findAllComponents({ name: 'v-input' })[0]!.vm.$emit('update:modelValue', 'X');
		expect(lastEmitted(withoutFlags)).not.toHaveProperty('no_index');
		expect(lastEmitted(withoutFlags)).not.toHaveProperty('no_follow');
	});

	it('keeps string and numeric priorities exactly as stored', async () => {
		for (const value of [STRING_PRIORITY, NUMERIC_PRIORITY]) {
			const wrapper = mountInterface({ value });
			wrapper.findAllComponents({ name: 'v-input' })[0]!.vm.$emit('update:modelValue', 'Renamed');
			expect((lastEmitted(wrapper) as any).sitemap).toEqual(value.sitemap);
		}
	});

	it('keeps unknown keys', async () => {
		const wrapper = mountInterface({ value: UNKNOWN_KEY });
		wrapper.findAllComponents({ name: 'v-textarea' })[0]!.vm.$emit('update:modelValue', 'New description');
		expect(lastEmitted(wrapper)).toEqual({ ...UNKNOWN_KEY, meta_description: 'New description' });
	});

	it('writes only the edited key on a null value', async () => {
		const wrapper = mountInterface({ value: null });
		wrapper.findAllComponents({ name: 'v-input' })[0]!.vm.$emit('update:modelValue', 'First title');
		expect(lastEmitted(wrapper)).toEqual({ title: 'First title' });
	});
});

describe('sitemap settings', () => {
	const options = { showSitemap: true, defaultChangeFrequency: 'yearly', defaultPriority: '1.0' };

	it('shows unset members empty with the collection default as a placeholder', async () => {
		const wrapper = mountInterface({ value: WITHOUT_SITEMAP, ...options });
		await openTab(wrapper, 'Advanced');

		const [frequency, priority] = wrapper.findAllComponents({ name: 'v-select' });
		expect(frequency!.props('modelValue')).toBeNull();
		expect(frequency!.props('placeholder')).toBe('Default: Yearly');
		expect(priority!.props('modelValue')).toBeNull();
		expect(priority!.props('placeholder')).toBe('Default: Very High (1.0)');
	});

	it('patches only the edited member and leaves an absent sibling absent', async () => {
		const wrapper = mountInterface({ value: WITHOUT_PRIORITY, ...options });
		await openTab(wrapper, 'Advanced');

		wrapper.findAllComponents({ name: 'v-select' })[0]!.vm.$emit('update:modelValue', 'weekly');
		expect(lastEmitted(wrapper)).toEqual({ ...WITHOUT_PRIORITY, sitemap: { change_frequency: 'weekly' } });
	});

	it('keeps a stored sibling when one member changes', async () => {
		const wrapper = mountInterface({ value: STRING_PRIORITY, ...options });
		await openTab(wrapper, 'Advanced');

		wrapper.findAllComponents({ name: 'v-select' })[0]!.vm.$emit('update:modelValue', 'daily');
		expect((lastEmitted(wrapper) as any).sitemap).toEqual({ priority: '0.8', change_frequency: 'daily' });
	});

	it('creates the sitemap object with just the edited member when none is stored', async () => {
		const wrapper = mountInterface({ value: WITHOUT_SITEMAP, ...options });
		await openTab(wrapper, 'Advanced');

		wrapper.findAllComponents({ name: 'v-select' })[1]!.vm.$emit('update:modelValue', '0.8');
		expect(lastEmitted(wrapper)).toEqual({ ...WITHOUT_SITEMAP, sitemap: { priority: '0.8' } });
	});
});

describe('field options', () => {
	it.each([
		['null custom fields and a null description template', { additionalFields: null, descriptionTemplate: null }],
		['absent custom fields', {}],
	])('renders with %s', (_label, options) => {
		const wrapper = mountInterface({ value: WITHOUT_SITEMAP, ...options });
		expect(wrapper.find('[role="tab"]').exists()).toBe(false);
		expect(wrapper.findAllComponents({ name: 'v-input' })).toHaveLength(1);
	});

	it('renders custom field rows that still carry legacy display settings', async () => {
		const additionalFields = [
			{ field: 'canonical', type: 'string', interface: 'input', required: true, display: 'raw', display_options: {} },
		];

		const wrapper = mountInterface({ value: { title: 'x', meta_description: 'y' }, additionalFields });
		await openTab(wrapper, 'Custom Fields');

		const [field] = wrapper.findComponent({ name: 'v-form' }).props('fields') as any[];
		expect(field.field).toBe('canonical');
		expect(field.meta.interface).toBe('input');
	});
});

describe('disabled', () => {
	it('reaches every editable control in every tab', async () => {
		const wrapper = mountInterface({
			value: STRING_PRIORITY,
			disabled: true,
			showSitemap: true,
			showSearchControls: true,
			additionalFields: [{ field: 'canonical', type: 'string' }],
		});

		expect(wrapper.findComponent({ name: 'v-input' }).props('disabled')).toBe(true);
		expect(wrapper.findComponent({ name: 'v-textarea' }).props('disabled')).toBe(true);

		await openTab(wrapper, 'Advanced');

		for (const select of wrapper.findAllComponents({ name: 'v-select' })) expect(select.props('disabled')).toBe(true);
		for (const toggle of wrapper.findAllComponents({ name: 'interface-boolean' }))
			expect(toggle.props('disabled')).toBe(true);

		await openTab(wrapper, 'Custom Fields');
		expect(wrapper.findComponent({ name: 'v-form' }).props('disabled')).toBe(true);
	});
});

describe('tabs', () => {
	it('falls back to Basic when the open tab disappears', async () => {
		const wrapper = mountInterface({ value: WITHOUT_SITEMAP, showSitemap: true });
		await openTab(wrapper, 'Advanced');
		expect(wrapper.findComponent({ name: 'v-select' }).exists()).toBe(true);

		await wrapper.setProps({ showSitemap: false });
		expect(wrapper.findComponent({ name: 'v-select' }).exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'v-input' }).exists()).toBe(true);
	});
});
