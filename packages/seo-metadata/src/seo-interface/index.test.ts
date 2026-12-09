import { describe, expect, it, vi } from 'vitest';

vi.mock('@cairncms/extensions-sdk', () => ({ defineInterface: (config: unknown) => config }));
vi.mock('./interface.vue', () => ({ default: {} }));

import seoInterface from './index';

const options = (seoInterface.options as (context: { collection: string }) => any[])({ collection: 'pages' });
const customFields = options.find((option) => option.field === 'additionalFields');
const rowFields: any[] = customFields.meta.options.fields;

describe('SEO interface options', () => {
	it('keeps the upstream IDs and option keys', () => {
		expect(seoInterface.id).toBe('seo-interface');

		expect(options.map((option) => option.field).filter(Boolean)).toEqual(
			expect.arrayContaining([
				'titleTemplate',
				'descriptionTemplate',
				'showOgImage',
				'showFocusKeyphrase',
				'showSearchControls',
				'showSitemap',
				'slugField',
				'contentFields',
				'defaultChangeFrequency',
				'defaultPriority',
				'additionalFields',
			])
		);
	});

	it('makes Custom SEO Fields optional', () => {
		expect(customFields.meta.required).toBeUndefined();
	});

	it('leaves the display pickers out of the custom field rows', () => {
		const names = rowFields.map((field) => field.field);

		expect(names).not.toContain('group-display');
		expect(names).not.toContain('display');
		expect(names).not.toContain('display_options');
		expect(rowFields.map((field) => field.meta?.interface)).not.toContain('system-display');
	});

	it('uses only translation keys that exist in CairnCMS for the row form', () => {
		const json = JSON.stringify(rowFields);

		expect(json).not.toContain('interfaces.list.interface_group');
		expect(json).not.toContain('geometry.All');
		expect(rowFields.find((field) => field.field === 'group-interface').name).toBe('Interface Options');
	});
});
