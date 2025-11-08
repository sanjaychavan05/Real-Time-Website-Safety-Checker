console.log('Background script starting...'); // Debug log

const browserAPI = typeof browser !== 'undefined' ? browser : chrome;
const API_KEY = 'AIzaSyB3RGR5npA5XP8D0xXeO2dWbg_Gn_R2FMs';
const API_URL = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';

// Initialize metrics storage
let pageMetrics = new Map();
let threatStats = {
  totalThreatsBlocked: 0,
  lastCheck: Date.now()
};

// Load stored stats on startup
browserAPI.storage.local.get(['threatStats'], (result) => {
  console.log('Loading stored threat stats...', result);
  if (result.threatStats) {
    threatStats = result.threatStats;
  }
});

// Add listeners for automatic URL checking
browserAPI.webNavigation.onCompleted.addListener(async (details) => {
  // Only check main frame navigation (not iframes)
  if (details.frameId === 0) {
    console.log('New page loaded, checking safety:', details.url);
    const safety = await checkUrlSafety(details.url);
    
    if (!safety.isSafe) {
      // Update popup data if it's open
      browserAPI.runtime.sendMessage({
        action: 'updateSafety',
        data: {
          safety,
          metrics: getTabMetrics(details.tabId),
          threatStats
        }
      }).catch(() => {
        // Ignore errors if popup is not open
      });
    }
  }
});

// Track requests for data usage
browserAPI.webRequest.onHeadersReceived.addListener(
  (details) => {
    console.log('Request received:', details.url); // Debug log
    
    if (details.tabId === -1) return;

    const metrics = pageMetrics.get(details.tabId) || {
      dataUsage: 0,
      resourceCount: 0,
      startTime: Date.now()
    };

    metrics.resourceCount++;
    
    const contentLengthHeader = details.responseHeaders?.find(
      h => h.name.toLowerCase() === 'content-length'
    );

    if (contentLengthHeader) {
      metrics.dataUsage += parseInt(contentLengthHeader.value, 10);
    }

    pageMetrics.set(details.tabId, metrics);
    console.log('Updated metrics for tab', details.tabId, metrics); // Debug log
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

// Clear metrics on tab close
browserAPI.tabs.onRemoved.addListener((tabId) => {
  console.log('Tab closed, clearing metrics:', tabId); // Debug log
  pageMetrics.delete(tabId);
});

async function checkUrlSafety(url) {
  console.log('Checking URL safety:', url); // Debug log
  
  // Skip checking for browser internal pages
  if (url.startsWith('chrome://') || url.startsWith('about:') || url.startsWith('chrome-extension://')) {
    return { isSafe: true, threatDetails: null };
  }
  
  const requestBody = {
    client: {
      clientId: 'safe-browsing-extension',
      clientVersion: '1.0'
    },
    threatInfo: {
      threatTypes: [
        'MALWARE',
        'SOCIAL_ENGINEERING',
        'UNWANTED_SOFTWARE',
        'POTENTIALLY_HARMFUL_APPLICATION'
      ],
      platformTypes: ['ANY_PLATFORM'],
      threatEntryTypes: ['URL'],
      threatEntries: [{ url }]
    }
  };

  try {
    const response = await fetch(`${API_URL}?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    const isSafe = !data.matches || data.matches.length === 0;

    if (!isSafe) {
      threatStats.totalThreatsBlocked++;
      threatStats.lastCheck = Date.now();
      await browserAPI.storage.local.set({ threatStats });

      browserAPI.notifications.create({
        type: 'basic',
        iconUrl: 'icon48.png',
        title: 'Security Warning!',
        message: `The website ${url} may be unsafe!\nThreat type: ${data.matches[0].threatType}`,
        priority: 2
      });
    }

    console.log('Safety check result:', { isSafe, data }); // Debug log
    return {
      isSafe,
      threatDetails: isSafe ? null : data.matches[0].threatType
    };
  } catch (error) {
    console.error('Error checking URL safety:', error);
    return {
      isSafe: false,
      threatDetails: 'Error checking website safety'
    };
  }
}

function getTabMetrics(tabId) {
  const metrics = pageMetrics.get(tabId) || {
    dataUsage: 0,
    resourceCount: 0,
    startTime: Date.now()
  };

  return {
    dataUsage: Math.round(metrics.dataUsage / 1024), // Convert to KB
    resourceCount: metrics.resourceCount,
    loadTime: Date.now() - metrics.startTime
  };
}

// Message handling
browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Received message:', message); // Debug log
  
  if (message.action === 'checkPage') {
    Promise.all([
      checkUrlSafety(message.url),
      Promise.resolve(getTabMetrics(message.tabId))
    ]).then(([safety, metrics]) => {
      const response = {
        safety,
        metrics,
        threatStats
      };
      console.log('Sending response:', response); // Debug log
      sendResponse(response);
    }).catch(error => {
      console.error('Error processing request:', error);
      sendResponse({
        safety: { isSafe: false, threatDetails: 'Error processing request' },
        metrics: { loadTime: 0, dataUsage: 0, resourceCount: 0 },
        threatStats
      });
    });
    return true; // Keep the message channel open
  }
});

console.log('Background script initialized'); // Debug log