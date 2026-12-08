import { createEffect, onCleanup, onMount } from "solid-js";
import { definePdEditor, type PdEditorElement } from "@andares/pdeditor/element";

/**
 * 无视觉的 Solid 适配层：把 `@andares/pdeditor` 接进三个页面，**不画任何一个像素**。
 *
 * 职责边界（这也是它存在的原因）：
 * - 注册 `<pd-editor>` 并给 Solid 补 JSX 类型，避免四个调用点各写一遍；
 * - 受控值桥接（signal ↔ 元素 property）与事件转发（`pd-input` / 焦点 / 键盘）；
 * - 把“测高”这件事收敛成一个显式句柄：宿主自己决定高度策略（底栏 1 行↔封顶、
 *   UAT 的 72–180px），bridge 只负责在宿主切回 `auto` 后给出真实内容高度。
 *
 * 它**不**接管高度：谁拥有伸缩算法，谁调用 `measure()`。这样 Composer 的
 * “pointerup 之后再收缩”和 UAT 的“边打边存 + 180px 封顶”都能原样保留。
 */

// 模块作用域注册：元素必须在首次渲染前定义。否则 Solid 会先创建未升级的元素，
// 属性写入时序（disabled / maxlength / placeholder）与升级时机都会变得难以推理。
// definePdEditor 在 Node/SSR 下安全返回 null，所以这里不需要环境保护。
definePdEditor();

/** Solid 的官方自定义元素写法：`prop:` 只对已知 property 生效，类型需要自己补。 */
type SolidElementAttributes = import("solid-js").JSX.HTMLAttributes<HTMLElement>;

declare module "solid-js" {
	namespace JSX {
		interface IntrinsicElements {
			"pd-editor": SolidElementAttributes;
		}
	}
}

export interface PdTextareaMetrics {
	/** 一行的高度：line-height + 内部上下 padding + 宿主上下 border（宿主盒模型口径） */
	oneLine: number;
	/** 内容高度：含编辑器内部 padding，不含宿主 border */
	content: number;
	/** `content + border`，等价于原生 textarea 的 `scrollHeight + border` */
	full: number;
	/** 宿主上下 border 之和 */
	border: number;
}

export interface PdTextareaHandle {
	element(): PdEditorElement | null;
	focus(): void;
	blur(): void;
	/**
	 * 当前值的**事实来源**。
	 *
	 * 保存 / Continue 这类边界要读它，而不是读 signal：中文组合输入期间
	 * `pd-input` 会推迟，signal 可能比输入法里的文本晚一拍。
	 */
	value(): string;
	/** 立即重算高度模式（宿主刚改过 height/max-height） */
	refreshLayout(): void;
	/** 同步测一次几何；宿主需要先把自己的高度切到 `auto` */
	measure(): PdTextareaMetrics;
}

export interface PdTextareaProps {
	/** signal 访问器，不是值：传 `value={draft()}` 会让 Solid 求值后失去响应性 */
	value: () => string;
	onInput: (value: string) => void;
	placeholder?: string;
	disabled?: boolean;
	maxLength?: number;
	/**
	 * 内部排版样式（`padding` 等）。**宿主样式表里不要再写 padding**：
	 * 引擎把 padding 应用在高亮层/输入层，外层再写一份就会双份偏移。
	 */
	styles?: Record<string, string>;
	class?: string;
	title?: string;
	ariaLabel?: string;
	/** 默认 true：与原生的 `<textarea spellcheck>` 默认行为保持一致 */
	spellcheck?: boolean;
	onKeyDown?: (event: KeyboardEvent) => void;
	onFocus?: () => void;
	onBlur?: () => void;
	/** 拿到句柄（组件挂载后一次；卸载时以 undefined 回调） */
	handle?: (handle: PdTextareaHandle | undefined) => void;
}

/** 读取两层盒模型：内层给 line-height/padding，外层给 border。 */
function measureMetrics(element: PdEditorElement | null): PdTextareaMetrics {
	if (!element?.editor) return { oneLine: 0, content: 0, full: 0, border: 0 };
	const inner = getComputedStyle(element.editor.textarea);
	const outer = getComputedStyle(element);
	const px = (value: string) => Number.parseFloat(value) || 0;
	const lineHeight = px(inner.lineHeight) || px(inner.fontSize) * 1.5;
	const padding = px(inner.paddingTop) + px(inner.paddingBottom);
	const border = px(outer.borderTopWidth) + px(outer.borderBottomWidth);
	const content = element.getContentHeight();
	return { oneLine: lineHeight + padding + border, content, full: content + border, border };
}

export function PdTextarea(props: PdTextareaProps) {
	let host: PdEditorElement | undefined;

	/**
	 * 元素对同值是 no-op（规范化后比较），所以这里可以无条件赋值：
	 * 用户输入 → `pd-input` → 宿主 signal 更新 → 这里回写同值 → 不动光标、不碰撤销。
	 */
	createEffect(() => {
		const element = host;
		if (!element) return;
		element.value = props.value();
	});

	createEffect(() => {
		const element = host;
		if (!element) return;
		element.placeholder = props.placeholder ?? "";
	});

	createEffect(() => {
		const element = host;
		if (!element) return;
		element.disabled = props.disabled ?? false;
	});

	createEffect(() => {
		const element = host;
		if (!element) return;
		element.maxLength = props.maxLength ?? -1;
	});

	// 对象只能走 property；数组/对象属性写成 JSX attribute 会被字符串化。
	createEffect(() => {
		const element = host;
		if (!element) return;
		element.styles = props.styles ?? null;
	});

	createEffect(() => {
		const element = host;
		if (!element) return;
		element.setAttribute("spellcheck", props.spellcheck === false ? "false" : "true");
	});

	const handle: PdTextareaHandle = {
		element: () => host ?? null,
		focus: () => host?.focus(),
		blur: () => host?.blur(),
		value: () => host?.value ?? "",
		refreshLayout: () => host?.refreshLayout(),
		measure: () => measureMetrics(host ?? null),
	};

	onMount(() => {
		const element = host;
		if (!element) return;
		const onInput = (event: Event) => {
			props.onInput((event as CustomEvent<{ value: string }>).detail.value);
		};
		const onFocus = () => props.onFocus?.();
		const onBlur = () => props.onBlur?.();
		// keydown 由内部 textarea 以 composed 冒泡上来：宿主的 Cmd/Ctrl+Enter
		// 与 PD 的 Enter 续行是两条独立路径，互不抢事件。
		const onKeyDown = (event: KeyboardEvent) => props.onKeyDown?.(event);
		element.addEventListener("pd-input", onInput);
		element.addEventListener("pd-focus", onFocus);
		element.addEventListener("pd-blur", onBlur);
		element.addEventListener("keydown", onKeyDown);
		props.handle?.(handle);
		onCleanup(() => {
			element.removeEventListener("pd-input", onInput);
			element.removeEventListener("pd-focus", onFocus);
			element.removeEventListener("pd-blur", onBlur);
			element.removeEventListener("keydown", onKeyDown);
			props.handle?.(undefined);
		});
	});

	return (
		<pd-editor
			ref={(node) => {
				host = node as PdEditorElement;
			}}
			class={props.class}
			title={props.title}
			aria-label={props.ariaLabel}
		/>
	);
}
