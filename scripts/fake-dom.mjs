// Minimal DOM surface for testing layer-settings controls without a browser.
export class Element extends EventTarget {
 children=[];attributes={};
 setAttribute(name,value){this.attributes[name]=value}
 replaceChildren(...items){this.children=[...items]}
 append(...items){for(const item of items)if(item instanceof Element)item.parent=this;this.children.push(...items)}
 after(...items){const siblings=this.parent.children,index=siblings.indexOf(this);for(const item of items)if(item instanceof Element)item.parent=this.parent;siblings.splice(index+1,0,...items)}
}
export const documentStub={createElement:()=>new Element()};
