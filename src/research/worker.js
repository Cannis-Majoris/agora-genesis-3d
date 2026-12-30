import { policyStudy } from './policy.js';

self.onmessage = ({ data }) => {
  try {
    const result = policyStudy(data, completed => self.postMessage({ completed }));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error:error.message });
  }
};
