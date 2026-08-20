/*
 * Copyright 2024 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {setupTestDom, teardownTestDom, asyncUpdate} from '../../test/dom-setup.js';
import assert from 'node:assert';
import {describe, it, beforeEach, afterEach, after, before} from 'node:test';
import {
  ComponentContext,
  MessageProcessor,
  Catalog,
  ComponentApi,
  SurfaceModel,
  Subscription,
} from '../../index.js';

describe('Modal Component', () => {
  let basicCatalog: Catalog<ComponentApi>;

  before(async () => {
    setupTestDom();
    basicCatalog = (await import('../index.js')).basicCatalog;
    await import('./Modal.js');
    await import('./Text.js');
  });

  after(teardownTestDom);

  let processor: MessageProcessor<ComponentApi>;
  let surface: SurfaceModel;
  let element: any = null;
  let subscription: Subscription | null = null;

  beforeEach(() => {
    processor = new MessageProcessor([basicCatalog]);
    processor.processMessages([
      {
        version: 'v0.9',
        createSurface: {
          surfaceId: 'test-surface',
          catalogId: basicCatalog.id,
        },
      },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 'test-surface',
          components: [
            {
              id: 'comp1',
              component: 'Modal',
              trigger: 'txt1',
              content: 'txt2',
            },
            {id: 'txt1', component: 'Text', text: 'Open Modal'},
            {id: 'txt2', component: 'Text', text: 'Modal Dialog Content'},
          ],
        },
      },
    ]);
    surface = processor.model.getSurface('test-surface')!;
  });

  afterEach(() => {
    subscription?.unsubscribe();
    subscription = null;
    if (element) {
      element.remove();
      element = null;
    }
  });

  it('should render trigger initially and open modal on click to render content', async () => {
    const el = document.createElement('a2ui-modal');
    element = el;
    document.body.appendChild(el);

    const context = new ComponentContext(surface, 'comp1');
    await asyncUpdate(el, (e: any) => {
      e.context = context;
    });

    assert.ok(el);
    const trigger = el.querySelector('.a2ui-modal-trigger') as HTMLElement;
    assert.ok(trigger);
    assert.ok(trigger.textContent?.includes('Open Modal'));

    // Initially closed
    assert.strictEqual(el.querySelector('.a2ui-modal-overlay'), null);

    // Click trigger to open
    trigger.click();
    await asyncUpdate(el, () => {});

    const overlay = el.querySelector('.a2ui-modal-overlay');
    assert.ok(overlay);
    const modalContent = el.querySelector('.a2ui-modal-content');
    assert.ok(modalContent);
    assert.ok(modalContent.textContent?.includes('Modal Dialog Content'));
  });

  it('should close when clicking the close button', async () => {
    const el = document.createElement('a2ui-modal');
    element = el;
    document.body.appendChild(el);

    const context = new ComponentContext(surface, 'comp1');
    await asyncUpdate(el, (e: any) => {
      e.context = context;
    });

    const trigger = el.querySelector('.a2ui-modal-trigger') as HTMLElement;
    trigger.click();
    await asyncUpdate(el, () => {});
    assert.ok(el.querySelector('.a2ui-modal-overlay'));

    const closeBtn = el.querySelector('button.a2ui-modal-close') as HTMLButtonElement;
    assert.ok(closeBtn);
    closeBtn.click();
    await asyncUpdate(el, () => {});

    assert.strictEqual(el.querySelector('.a2ui-modal-overlay'), null);
  });

  it('should close when clicking the outside backdrop', async () => {
    const el = document.createElement('a2ui-modal');
    element = el;
    document.body.appendChild(el);

    const context = new ComponentContext(surface, 'comp1');
    await asyncUpdate(el, (e: any) => {
      e.context = context;
    });

    const trigger = el.querySelector('.a2ui-modal-trigger') as HTMLElement;
    trigger.click();
    await asyncUpdate(el, () => {});
    assert.ok(el.querySelector('.a2ui-modal-overlay'));

    const overlay = el.querySelector('.a2ui-modal-overlay') as HTMLElement;
    overlay.click();
    await asyncUpdate(el, () => {});

    assert.strictEqual(el.querySelector('.a2ui-modal-overlay'), null);
  });

  it('should not close when clicking inside', async () => {
    const el = document.createElement('a2ui-modal');
    element = el;
    document.body.appendChild(el);

    const context = new ComponentContext(surface, 'comp1');
    await asyncUpdate(el, (e: any) => {
      e.context = context;
    });

    const trigger = el.querySelector('.a2ui-modal-trigger') as HTMLElement;
    trigger.click();
    await asyncUpdate(el, () => {});
    assert.ok(el.querySelector('.a2ui-modal-overlay'));

    const content = el.querySelector('.a2ui-modal-content') as HTMLElement;
    content.click();
    await asyncUpdate(el, () => {});

    // Modal overlay should remain open because inner content click event stops propagation
    assert.ok(el.querySelector('.a2ui-modal-overlay'));
  });
});
