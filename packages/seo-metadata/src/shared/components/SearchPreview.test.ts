// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { globalMountOptions } from '../../testing';

vi.mock('@cairncms/extensions-sdk', () => ({
	useStores: () => ({
		useServerStore: () => ({ info: { project: { project_name: 'Example Project' } } }),
	}),
}));

import SearchPreview from './SearchPreview.vue';

function mountPreview() {
	return mount(SearchPreview, {
		props: { title: 'A title', metaDescription: 'A description', collection: 'pages' },
		global: globalMountOptions,
	});
}

describe('search preview', () => {
	it('shows the project name from the server info', () => {
		expect(mountPreview().text()).toContain('Example Project');
	});

	it('swaps a failing favicon for an icon once instead of retrying it', async () => {
		const wrapper = mountPreview();
		const favicon = wrapper.find('img.preview-url-favicon');

		await favicon.trigger('error');

		expect(wrapper.find('img.preview-url-favicon').exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'v-icon' }).props('name')).toBe('public');
	});
});
