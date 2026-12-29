// Minimal DOM surface for testing layer-settings controls without a browser.
export class Element extends EventTarget {
 children=[];
 append(...items){this.children.push(...items)}
}
export const documentStub={createElement:()=>new Element()};
