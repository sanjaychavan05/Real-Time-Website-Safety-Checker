const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

document.addEventListener('DOMContentLoaded', () => {
  console.log('Popup opened'); // Debug log
  
  const statusContainer = document.getElementById('statusContainer');
  
  function updateDisplay(data) {
    console.log('Updating display with data:', data); // Debug log
    
    if (!data) {
      statusContainer.textContent = 'Error: No response from background script';
      return;
    }

    const { safety, metrics, threatStats } = data;
    
    // Update safety status
    statusContainer.className = `status-container ${safety.isSafe ? 'safe' : 'unsafe'}`;
    statusContainer.textContent = safety.isSafe ? 
      'This website is safe' : 
      `Warning: ${safety.threatDetails}`;
    
    // Update metrics
    document.getElementById('loadTime').textContent = metrics.loadTime ? `${metrics.loadTime}ms` : '-';
    document.getElementById('dataUsage').textContent = metrics.dataUsage ? `${metrics.dataUsage}KB` : '-';
    document.getElementById('resourceCount').textContent = metrics.resourceCount || '-';
    
    // Update threat stats
    document.getElementById('threatsBlocked').textContent = threatStats.totalThreatsBlocked || '-';
  }
  
  // Get current tab and check safety
  browserAPI.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    console.log('Active tab:', tabs[0]); // Debug log
    
    if (tabs[0]?.url) {
      const message = {
        action: 'checkPage',
        url: tabs[0].url,
        tabId: tabs[0].id
      };
      
      console.log('Sending message to background:', message); // Debug log
      
      browserAPI.runtime.sendMessage(message, (response) => {
        console.log('Received response:', response); // Debug log
        
        if (browserAPI.runtime.lastError) {
          console.error('Runtime error:', browserAPI.runtime.lastError);
          statusContainer.textContent = 'Error: Could not connect to background script';
          return;
        }
        
        updateDisplay(response);
      });
    } else {
      statusContainer.textContent = 'Error: No active tab URL found';
    }
  });
});