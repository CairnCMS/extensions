<script setup lang="ts">
import type { Ref } from 'vue';
import { inject, ref, toRef, toRefs, watch } from 'vue';
import { useSeoI18n } from '../../lang/use-seo-i18n';
import { useSeoField } from '../../shared/composables/useSeoField';
import { useTemplateGenerate } from '../../shared/composables/useTemplateGenerate';
import { seoRules } from '../../shared/rulesets';
import { stripHtml } from '../../shared/utils';
import SeoFieldWrapper from './SeoFieldWrapper.vue';

const props = defineProps<{
	modelValue: string;
	template?: string;
	disabled?: boolean;
	collection: string;
}>();

const emit = defineEmits(['update:modelValue']);
const { t } = useSeoI18n();
const values = inject('values', ref({})) as Ref<Record<string, any>>;

const { modelValue } = toRefs(props);

const { state } = useSeoField(modelValue, seoRules.meta_description);
const { generate, invalidate } = useTemplateGenerate(toRef(props, 'collection'), values);

watch(modelValue, invalidate);

async function onGenerate() {
	if (!props.template) return;

	const rendered = await generate(props.template);
	if (rendered !== null) emit('update:modelValue', stripHtml(rendered));
}
</script>

<template>
	<SeoFieldWrapper :label="t('seo_plugin.ui.meta_description')" :state="state" :rule="seoRules.meta_description">
		<v-textarea
			:model-value="modelValue"
			:disabled="disabled"
			:placeholder="t('seo_plugin.placeholders.enter_description')"
			@update:model-value="emit('update:modelValue', $event)"
		>
			<template v-if="template && !disabled" #append>
				<v-button
					v-tooltip="t('seo_plugin.interface.generate_from_template')"
					x-small
					secondary
					icon
					class="template-button"
					@click="onGenerate"
				>
					<v-icon name="auto_fix_high" />
				</v-button>
			</template>
		</v-textarea>
	</SeoFieldWrapper>
</template>

<style scoped>
.field {
	display: flex;
	flex-direction: column;
}
.label {
	font-weight: bold;
	margin-bottom: 0.5rem;
}
.hint {
	font-size: 0.875rem;
	color: var(--foreground-subdued);
}

/* Core's textarea puts the append slot below the text */
.template-button {
	display: flex;
	inline-size: fit-content;
	margin: 0 8px 8px auto;
}
</style>
