<script setup lang="ts">
import type { SeoInterfaceOptions, SeoValue } from '../shared/types/seo';
import { useStores } from '@cairncms/extensions-sdk';
import { computed } from 'vue';
import { useSeoI18n } from '../lang/use-seo-i18n';
import SeoStatus from './SeoStatus.vue';

const props = defineProps<{
	value: SeoValue | unknown[];
	collection: string;
	interfaceOptions: SeoInterfaceOptions | null;
	field: string;
	showSearchPreview?: boolean;
}>();

const { t } = useSeoI18n();
const { useRelationsStore } = useStores();

// A column such as `translations.seo` arrives as an array with empty translations already removed,
// so it cannot support an honest combined status. The Translations display shows each one instead.
const isList = computed(() => Array.isArray(props.value));

const translationsField = computed(() => {
	const parents = useRelationsStore()
		.getRelationsForCollection(props.collection)
		.filter(
			(relation: { collection: string; meta?: { one_field?: string | null } }) =>
				relation.collection === props.collection && relation.meta?.one_field
		);

	return parents.length === 1 ? parents[0].meta.one_field : 'translations';
});

const hint = computed(() =>
	t('seo_plugin.ui.translations_display_hint', {
		field: translationsField.value,
		template: `{{${props.field.split('.').at(-1)}}}`,
	})
);
</script>

<template>
	<div class="seo-display">
		<v-menu v-if="isList" trigger="hover" :delay="300" show-arrow>
			<template #activator>
				<v-chip outlined>
					<v-icon name="translate" class="neutral" />
				</v-chip>
			</template>
			<div class="preview-box">
				<small class="hint">{{ hint }}</small>
			</div>
		</v-menu>
		<SeoStatus
			v-else
			:value="value as SeoValue"
			:collection="collection"
			:interface-options="interfaceOptions"
			:show-search-preview="showSearchPreview"
		/>
	</div>
</template>

<style lang="scss" scoped>
@use '../shared/styles/status.scss' as *;

/* Inline so it fits core's one-line template renderer, for example inside the Translations display */
.seo-display {
	display: inline-flex;
	vertical-align: middle;
}

.hint {
	color: var(--foreground-subdued);
}
</style>
