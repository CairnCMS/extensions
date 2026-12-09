// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { globalMountOptions } from '../../testing';

const { api, state, notify } = vi.hoisted(() => ({
	api: { get: vi.fn(), patch: vi.fn() },
	state: { canReadFiles: true, canUpdateFiles: true },
	notify: vi.fn(),
}));

vi.mock('@cairncms/extensions-sdk', () => ({
	useApi: () => api,
	useStores: () => ({
		useCollectionsStore: () => ({
			getCollection: (name: string) => (state.canReadFiles && name === 'directus_files' ? { collection: name } : null),
		}),
		usePermissionsStore: () => ({ hasPermission: () => state.canUpdateFiles }),
		useNotificationsStore: () => ({ add: notify }),
	}),
}));

import OgImage from './OgImage.vue';

const ID = '3f2a8c1e-4b6d-4e2f-9a1b-7c8d9e0f1a2b';
const OTHER = '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e';

const FILE = {
	id: ID,
	title: 'Trail Pack',
	type: 'image/jpeg',
	width: 1200,
	height: 630,
	filesize: 65_348,
	filename_download: 'trail-pack.jpg',
	modified_on: '2026-12-01T10:00:00Z',
};

function mountImage(props: Record<string, unknown> = {}) {
	return mount(OgImage, { props: { crop: true, ...props }, global: globalMountOptions });
}

function fileRequests() {
	return api.get.mock.calls.filter(([url]) => String(url).startsWith('/files/'));
}

function allRequestedUrls() {
	return [...api.get.mock.calls, ...api.patch.mock.calls].map(([url]) => String(url));
}

beforeEach(() => {
	state.canReadFiles = true;
	state.canUpdateFiles = true;
	notify.mockReset();
	api.patch.mockReset();
	api.get.mockReset();

	api.get.mockImplementation(async (url: string) => ({
		data: { data: url.startsWith('/files/') ? FILE : new Blob() },
	}));

	URL.createObjectURL = vi.fn(() => 'blob:local');
	URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('no image', () => {
	it.each([null, undefined, ''])('shows the picker for %j and makes no request', async (value) => {
		const wrapper = mountImage({ value });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'v-upload' }).exists()).toBe(true);
		expect(api.get).not.toHaveBeenCalled();
	});

	it('shows the no-image state when disabled', async () => {
		const wrapper = mountImage({ value: '', disabled: true });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'v-upload' }).exists()).toBe(false);
		expect(wrapper.text()).toContain('No File Selected');
	});
});

describe('loading a stored image', () => {
	it.each([`${ID}.jpg`, `${ID}-k3j4h5g6f7.jpg`, ID])('loads %s through its file ID only', async (value) => {
		const wrapper = mountImage({ value });
		await flushPromises();

		expect(fileRequests()).toEqual([[`/files/${ID}`, expect.anything()]]);
		const src = wrapper.findComponent({ name: 'v-image' }).props('src') as string;
		expect(src).toBe(`/assets/${ID}?key=system-large-cover&cache-buster=2026-12-01T10%3A00%3A00Z`);
	});

	it('requests only the file ID for a value with a crafted suffix and keeps the stored value', async () => {
		const value = `${ID}/../../flows/trigger/${OTHER}`;
		const wrapper = mountImage({ value });
		await flushPromises();

		expect(fileRequests()).toEqual([[`/files/${ID}`, expect.anything()]]);
		expect(wrapper.findComponent({ name: 'v-image' }).props('src')).toMatch(new RegExp(`^/assets/${ID}\\?`));
		expect(allRequestedUrls().some((url) => url.includes('flows'))).toBe(false);
		expect(wrapper.emitted('input')).toBeUndefined();
	});

	it('takes details only from the server and never from the stored value', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		expect(wrapper.text()).toContain('Trail Pack');
		expect(wrapper.text()).toContain('1200x630');
	});

	it('renders an SVG from the plain asset path', async () => {
		api.get.mockImplementation(async () => ({ data: { data: { ...FILE, type: 'image/svg+xml' } } }));
		const wrapper = mountImage({ value: ID });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'v-image' }).props('src')).toBe(`/assets/${ID}`);
	});

	it('never puts an access token in any rendered address or request', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		await wrapper.findAll('.stub-v-button')[0]!.trigger('click');
		await flushPromises();

		expect(wrapper.html()).not.toContain('access_token');
		expect(allRequestedUrls().join(' ')).not.toContain('access_token');
	});

	it('shows the error and only the remove action for a deleted or unreadable file', async () => {
		api.get.mockRejectedValue({ response: { data: { errors: [{ extensions: { code: 'FORBIDDEN' } }] } } });
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		expect(wrapper.find('.image-error').exists()).toBe(true);
		expect(wrapper.findAll('.actions .stub-v-button')).toHaveLength(1);
		expect(wrapper.findComponent({ name: 'drawer-item' }).exists()).toBe(false);
	});

	it('shows the no-access notice and makes no request for users who cannot read files', async () => {
		state.canReadFiles = false;
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		expect(wrapper.text()).toContain("You don't have access to files");
		expect(api.get).not.toHaveBeenCalled();
	});
});

describe('values that are not library files', () => {
	it.each([[{ id: ID, type: 'image/png' }], ['../users/me'], ['not-a-file'], [42]])(
		'makes no request for %j and offers removal',
		async (value) => {
			const wrapper = mountImage({ value });
			await flushPromises();

			expect(api.get).not.toHaveBeenCalled();
			expect(wrapper.text()).toContain("doesn't point to a file in the library");

			await wrapper.find('.reference-notice .stub-v-button').trigger('click');
			expect(wrapper.emitted('input')).toEqual([[null]]);
		}
	);

	it('keeps a web address, never loads it, and says why', async () => {
		const wrapper = mountImage({ value: 'https://cdn.example.com/og.jpg' });
		await flushPromises();

		expect(api.get).not.toHaveBeenCalled();
		expect(wrapper.findComponent({ name: 'v-image' }).exists()).toBe(false);
		expect(wrapper.text()).toContain('web address');
		expect(wrapper.emitted('input')).toBeUndefined();
	});

	it('hides the remove action when disabled', async () => {
		const wrapper = mountImage({ value: 'not-a-file', disabled: true });
		await flushPromises();

		expect(wrapper.find('.reference-notice .stub-v-button').exists()).toBe(false);
	});
});

describe('selection and removal', () => {
	it('stores the selected file name when it starts with the ID', async () => {
		const wrapper = mountImage({ value: null });
		wrapper.findComponent({ name: 'v-upload' }).vm.$emit('input', { id: ID, filename_disk: `${ID}.png` });

		expect(wrapper.emitted('input')).toEqual([[`${ID}.png`]]);
	});

	it('falls back to the bare ID when the file name is not readable', async () => {
		const wrapper = mountImage({ value: null });
		wrapper.findComponent({ name: 'v-upload' }).vm.$emit('input', { id: ID });

		expect(wrapper.emitted('input')).toEqual([[ID]]);
	});

	it('ignores a null upload result without throwing', async () => {
		const wrapper = mountImage({ value: null });
		wrapper.findComponent({ name: 'v-upload' }).vm.$emit('input', null);

		expect(wrapper.emitted('input')).toBeUndefined();
	});

	it('emits null when the editor removes the image', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		const buttons = wrapper.findAll('.actions .stub-v-button');
		await buttons[buttons.length - 1]!.trigger('click');

		expect(wrapper.emitted('input')).toEqual([[null]]);
	});

	it('resets without emitting when the value is cleared from outside', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		await wrapper.setProps({ value: null });

		expect(wrapper.emitted('input')).toBeUndefined();
		expect(wrapper.findComponent({ name: 'v-upload' }).exists()).toBe(true);
	});

	it('discards a response for an image that was replaced while loading', async () => {
		let resolveFirst!: (value: unknown) => void;

		api.get.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
		api.get.mockImplementationOnce(async () => ({ data: { data: { ...FILE, id: OTHER, title: 'Second' } } }));

		const wrapper = mountImage({ value: `${ID}.jpg` });
		await wrapper.setProps({ value: `${OTHER}.jpg` });
		await flushPromises();

		resolveFirst({ data: { data: { ...FILE, title: 'First' } } });
		await flushPromises();

		expect(wrapper.text()).toContain('Second');
		expect(wrapper.text()).not.toContain('First');
	});

	it('ignores a late response for an image the editor switched away from and back again', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		let resolveOther!: (value: unknown) => void;
		api.get.mockImplementationOnce(() => new Promise((resolve) => (resolveOther = resolve)));

		await wrapper.setProps({ value: `${OTHER}.jpg` });
		await wrapper.setProps({ value: `${ID}.jpg` });
		resolveOther({ data: { data: { ...FILE, id: OTHER, title: 'Second' } } });
		await flushPromises();

		expect(wrapper.text()).toContain('Trail Pack');
		expect(wrapper.findComponent({ name: 'drawer-item' }).props('primaryKey')).toBe(ID);
	});

	it('ignores a late failure for an image the editor switched away from and back again', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		let rejectOther!: (reason: unknown) => void;
		api.get.mockImplementationOnce(() => new Promise((_resolve, reject) => (rejectOther = reject)));

		await wrapper.setProps({ value: `${OTHER}.jpg` });
		await wrapper.setProps({ value: `${ID}.jpg` });

		expect(wrapper.findComponent({ name: 'v-skeleton-loader' }).exists()).toBe(false);

		rejectOther({ response: { data: { errors: [{ extensions: { code: 'FORBIDDEN' } }] } } });
		await flushPromises();

		expect(wrapper.find('.image-error').exists()).toBe(false);
		expect(wrapper.text()).toContain('Trail Pack');
	});

	it('shows an unknown error when a request rejects without an error value', async () => {
		api.get.mockRejectedValueOnce(undefined);
		const wrapper = mountImage({ value: ID });
		await flushPromises();

		expect(wrapper.find('.image-error').text()).toContain('Unexpected Error');
	});
});

describe('download', () => {
	it('fetches the file with the API client and saves it locally', async () => {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		await wrapper.findAll('.actions .stub-v-button')[0]!.trigger('click');
		await flushPromises();

		expect(api.get).toHaveBeenCalledWith(`/assets/${ID}`, { params: { download: true }, responseType: 'blob' });
		expect(URL.createObjectURL).toHaveBeenCalled();
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');
	});

	it('names the download after the image it started from, even if the selection changes meanwhile', async () => {
		const names: string[] = [];

		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
			names.push(this.download);
		});

		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();

		let resolveAsset!: (value: unknown) => void;
		api.get.mockImplementationOnce(() => new Promise((resolve) => (resolveAsset = resolve)));
		await wrapper.findAll('.actions .stub-v-button')[0]!.trigger('click');

		api.get.mockImplementationOnce(async () => ({
			data: { data: { ...FILE, id: OTHER, filename_download: 'other.jpg' } },
		}));

		await wrapper.setProps({ value: `${OTHER}.jpg` });
		await flushPromises();
		resolveAsset({ data: new Blob() });
		await flushPromises();

		expect(names).toEqual(['trail-pack.jpg']);
	});
});

describe('file details panel', () => {
	async function openDetails() {
		const wrapper = mountImage({ value: `${ID}.jpg` });
		await flushPromises();
		await wrapper.findAll('.actions .stub-v-button')[1]!.trigger('click');
		return wrapper;
	}

	it('opens read-only for a role that cannot update files', async () => {
		state.canUpdateFiles = false;
		const wrapper = await openDetails();

		expect(wrapper.findComponent({ name: 'drawer-item' }).props('disabled')).toBe(true);
	});

	it('opens editable for a role that can update files', async () => {
		const wrapper = await openDetails();

		expect(wrapper.findComponent({ name: 'drawer-item' }).props('disabled')).toBe(false);
		expect(wrapper.findComponent({ name: 'drawer-item' }).props('active')).toBe(true);
	});

	it('saves to the file without its primary key, refreshes the details, and never emits', async () => {
		api.patch.mockResolvedValue({});
		const wrapper = await openDetails();
		api.get.mockClear();

		wrapper.findComponent({ name: 'drawer-item' }).vm.$emit('input', { id: ID, title: 'Renamed' });
		await flushPromises();

		expect(api.patch).toHaveBeenCalledWith(`/files/${ID}`, { title: 'Renamed' });
		expect(fileRequests()).toHaveLength(1);
		expect(wrapper.emitted('input')).toBeUndefined();
	});

	it('keeps a rejected draft for reopening and clears it after a corrected save', async () => {
		api.patch.mockRejectedValueOnce({ response: { data: { errors: [{ extensions: { code: 'INVALID_PAYLOAD' } }] } } });
		const wrapper = await openDetails();
		const drawer = () => wrapper.findComponent({ name: 'drawer-item' });

		drawer().vm.$emit('input', { id: ID, title: '' });
		await flushPromises();

		expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', code: 'INVALID_PAYLOAD' }));
		expect(drawer().props('edits')).toEqual({ title: '' });
		expect(wrapper.emitted('input')).toBeUndefined();

		api.patch.mockResolvedValueOnce({});
		drawer().vm.$emit('input', { id: ID, title: 'Fixed' });
		await flushPromises();

		expect(api.patch).toHaveBeenLastCalledWith(`/files/${ID}`, { title: 'Fixed' });
		expect(drawer().props('edits')).toBeUndefined();
	});

	it('discards a kept draft when a different image is selected', async () => {
		api.patch.mockRejectedValueOnce({ response: {} });
		const wrapper = await openDetails();

		wrapper.findComponent({ name: 'drawer-item' }).vm.$emit('input', { id: ID, title: 'Draft' });
		await flushPromises();

		await wrapper.setProps({ value: `${OTHER}.jpg` });
		api.get.mockImplementation(async () => ({ data: { data: { ...FILE, id: OTHER } } }));
		await wrapper.setProps({ value: `${OTHER}.png` });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'drawer-item' }).props('edits')).toBeUndefined();
	});

	it('keeps the panel on the newly selected image when an earlier save finishes late', async () => {
		let resolvePatch!: (value: unknown) => void;
		api.patch.mockImplementationOnce(() => new Promise((resolve) => (resolvePatch = resolve)));

		const wrapper = await openDetails();
		const drawer = () => wrapper.findComponent({ name: 'drawer-item' });

		drawer().vm.$emit('input', { id: ID, title: 'Renamed' });

		api.get.mockImplementation(async () => ({ data: { data: { ...FILE, id: OTHER, title: 'Second' } } }));
		await wrapper.setProps({ value: `${OTHER}.jpg` });
		await flushPromises();
		api.get.mockClear();

		resolvePatch({});
		await flushPromises();

		expect(fileRequests()).toEqual([]);
		expect(wrapper.text()).toContain('Second');
		expect(drawer().props('primaryKey')).toBe(OTHER);
		expect(wrapper.findComponent({ name: 'v-image' }).props('src')).toMatch(new RegExp(`^/assets/${OTHER}\\?`));

		api.patch.mockResolvedValueOnce({});
		drawer().vm.$emit('input', { id: OTHER, title: 'Next' });
		await flushPromises();

		expect(api.patch).toHaveBeenLastCalledWith(`/files/${OTHER}`, { title: 'Next' });
	});

	it('keeps a newer rejected draft when an earlier save for the same file succeeds late', async () => {
		let resolveFirst!: (value: unknown) => void;
		api.patch.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
		api.patch.mockRejectedValueOnce({ response: {} });

		const wrapper = await openDetails();
		const drawer = () => wrapper.findComponent({ name: 'drawer-item' });

		drawer().vm.$emit('input', { id: ID, title: 'First' });
		drawer().vm.$emit('input', { id: ID, title: 'Second' });
		await flushPromises();

		resolveFirst({});
		await flushPromises();

		expect(drawer().props('edits')).toEqual({ title: 'Second' });
	});

	it('keeps no draft when an earlier save is rejected after a newer one succeeded', async () => {
		let rejectFirst!: (reason: unknown) => void;
		api.patch.mockImplementationOnce(() => new Promise((_resolve, reject) => (rejectFirst = reject)));
		api.patch.mockResolvedValueOnce({});

		const wrapper = await openDetails();
		const drawer = () => wrapper.findComponent({ name: 'drawer-item' });

		drawer().vm.$emit('input', { id: ID, title: 'First' });
		drawer().vm.$emit('input', { id: ID, title: 'Second' });
		await flushPromises();

		rejectFirst({ response: {} });
		await flushPromises();

		expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
		expect(drawer().props('edits')).toBeUndefined();
	});

	it.each([
		['refreshes after a successful save', 'resolve'],
		['keeps a rejected draft', 'reject'],
	])('%s for a stored reference in uppercase', async (_label, outcome) => {
		if (outcome === 'resolve') api.patch.mockResolvedValueOnce({});
		else api.patch.mockRejectedValueOnce({ response: {} });

		const wrapper = mountImage({ value: `${ID.toUpperCase()}.jpg` });
		await flushPromises();
		await wrapper.findAll('.actions .stub-v-button')[1]!.trigger('click');
		api.get.mockClear();

		wrapper.findComponent({ name: 'drawer-item' }).vm.$emit('input', { id: ID, title: 'Renamed' });
		await flushPromises();

		if (outcome === 'resolve') {
			expect(fileRequests()).toHaveLength(1);
		} else {
			expect(wrapper.findComponent({ name: 'drawer-item' }).props('edits')).toEqual({ title: 'Renamed' });
		}
	});

	it('treats IDs that differ only by letter case as different files, as SQLite stores them', async () => {
		const UPPER = ID.toUpperCase();

		api.get.mockImplementation(async (url: string) => ({
			data: { data: url === `/files/${UPPER}` ? { ...FILE, id: UPPER, title: 'Uppercase Record' } : FILE },
		}));

		const wrapper = await openDetails();
		await wrapper.setProps({ value: `${UPPER}.jpg` });
		await flushPromises();

		expect(fileRequests().at(-1)![0]).toBe(`/files/${UPPER}`);
		expect(wrapper.text()).toContain('Uppercase Record');
		expect(wrapper.findComponent({ name: 'drawer-item' }).props('primaryKey')).toBe(UPPER);

		api.patch.mockResolvedValueOnce({});
		wrapper.findComponent({ name: 'drawer-item' }).vm.$emit('input', { id: UPPER, title: 'Renamed' });
		await flushPromises();

		expect(api.patch).toHaveBeenLastCalledWith(`/files/${UPPER}`, { title: 'Renamed' });
	});

	it('reports a save that rejects without an error value as an unknown error', async () => {
		api.patch.mockRejectedValueOnce(undefined);
		const wrapper = await openDetails();

		wrapper.findComponent({ name: 'drawer-item' }).vm.$emit('input', { id: ID, title: 'Renamed' });
		await flushPromises();

		expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', code: 'UNKNOWN' }));
	});

	it('reports a failed refresh after a successful save as a refresh problem and keeps the details', async () => {
		api.patch.mockResolvedValue({});
		const wrapper = await openDetails();
		api.get.mockRejectedValueOnce({ response: { status: 500 } });

		wrapper.findComponent({ name: 'drawer-item' }).vm.$emit('input', { title: 'Renamed' });
		await flushPromises();

		expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));
		expect(notify).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
		expect(wrapper.text()).toContain('Trail Pack');
		expect(wrapper.find('.image-error').exists()).toBe(false);
	});
});
