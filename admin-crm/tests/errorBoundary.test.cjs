const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const React = require('react');

const originalLoad = Module._load;
const passthrough = name => props => React.createElement(name, props, props?.children);

Module._load = function(request, parent, isMain) {
  if (request === 'react-native') {
    return { View: passthrough('View'), StyleSheet: { create: value => value } };
  }
  if (request === '@expo/vector-icons') return { Ionicons: passthrough('Ionicons') };
  if (request === './PressableOpacity') return { PressableOpacity: 'PressableOpacity' };
  if (request === './AppText') return { AppText: passthrough('AppText') };
  if (request === './../constants/theme' || request === '../constants/theme') {
    return {
      Typography: { h2: {}, bodySm: {}, body: {} },
      Radius: { xs: 4, sm: 8, md: 10, lg: 14, xl: 20, pill: 999 },
      Spacing: { xs: 4, sm: 8, md: 16, lg: 28, xl: 40 },
      LightColors: { bg: { primary: '#FAF9F7' }, text: { primary: '#1C1A18', secondary: '#5A544D' }, primary: '#A33D2E', danger: '#B3402F' },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

global.__DEV__ = true;
const { ErrorBoundary } = require('../.test-dist/components/ErrorBoundary.js');
Module._load = originalLoad;

function collectText(node, output = []) {
  if (node === null || node === undefined || typeof node === 'boolean') return output;
  if (typeof node === 'string' || typeof node === 'number') {
    output.push(String(node));
    return output;
  }
  if (Array.isArray(node)) {
    node.forEach(child => collectText(child, output));
    return output;
  }
  if (React.isValidElement(node)) collectText(node.props.children, output);
  return output;
}

test('captures render errors in boundary state', () => {
  const error = new Error('render failed');
  assert.deepEqual(ErrorBoundary.getDerivedStateFromError(error), { hasError: true, error });
});

test('renders a supplied fallback after an error', () => {
  const fallback = React.createElement('Fallback');
  const boundary = new ErrorBoundary({ children: null, fallback });
  boundary.state = { hasError: true, error: new Error('failed') };
  assert.equal(boundary.render(), fallback);
});

test('renders a recoverable error message and retry control', () => {
  const boundary = new ErrorBoundary({ children: React.createElement('Child') });
  boundary.state = { hasError: true, error: new Error('network failed') };
  // The unit test invokes the handler without mounting a React tree; emulate
  // React's state merge so the test verifies the reset payload, not lifecycle behavior.
  boundary.setState = update => { boundary.state = { ...boundary.state, ...update }; };
  const tree = boundary.render();
  assert.ok(collectText(tree).includes('network failed'));
  const findRetry = node => {
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = findRetry(child);
        if (found) return found;
      }
      return null;
    }
    if (!React.isValidElement(node)) return null;
    if (node.type === 'PressableOpacity') return node;
    return findRetry(node.props.children);
  };
  const retry = findRetry(tree);
  assert.ok(retry, 'retry control should be rendered');
  retry.props.onPress();
  assert.deepEqual(boundary.state, { hasError: false, error: null });
});

test('forwards caught errors to the optional error callback', () => {
  let captured;
  const boundary = new ErrorBoundary({
    children: null,
    onError: (error, info) => { captured = { error, info }; }
  });
  const error = new Error('caught');
  const info = { componentStack: 'stack' };
  boundary.componentDidCatch(error, info);
  assert.deepEqual(captured, { error, info });
});


test('logs sanitized diagnostics when an error is caught', () => {
  const originalError = console.error;
  let logged;
  console.error = (...args) => { logged = args; };
  try {
    const boundary = new ErrorBoundary({ children: null });
    boundary.componentDidCatch(new Error('sensitive request detail'), {
      componentStack: '\n    in InvoiceScreen'
    });
    assert.equal(logged[0], '[ErrorBoundary] Unhandled render error');
    assert.deepEqual(logged[1], {
      name: 'Error',
      componentStack: '\n    in InvoiceScreen'
    });
    assert.equal(JSON.stringify(logged).includes('sensitive request detail'), false);
  } finally {
    console.error = originalError;
  }
});
