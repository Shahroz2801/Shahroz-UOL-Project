let cart = getStoredCart();
let total = calculateCartTotal();

document.addEventListener('DOMContentLoaded', initializeApp);

function apiUrl(path) {
    const baseUrl = apiBaseUrl();
    if (baseUrl) return baseUrl + path;
    return path;
}

function apiBaseUrl() {
    const configuredBaseUrl = window.APP_CONFIG && window.APP_CONFIG.apiBaseUrl;
    if (configuredBaseUrl) {
        return configuredBaseUrl.replace(/\/$/, '');
    }
    if (window.location.protocol === 'file:') {
        return 'http://127.0.0.1:5000';
    }
    const host = window.location.hostname;
    if (host === '127.0.0.1' || host === 'localhost') {
        return 'http://127.0.0.1:5000';
    }
    return '';
}

function hasConfiguredBackend() {
    return Boolean(window.APP_CONFIG && window.APP_CONFIG.apiBaseUrl);
}

function isLikelyStaticHosting() {
    const host = window.location.hostname;
    return host.endsWith('.edgeone.app') || host.endsWith('.pages.dev') || host.endsWith('.netlify.app');
}

function apiBaseDescription() {
    return apiBaseUrl() || window.location.origin || 'local backend';
}

function initializeApp() {
    updateAuthUI();
    addEventListeners();
    renderProducts();
    setupCategoryFilter();
    setupGoogleSignIn();
    normalizeHeaderLabels();
    checkLogin();
    updateCartIcon();
    updateCart();
}

function isProtectedPage() {
    const page = window.location.pathname.split('/').pop() || 'index.html';
    return page === 'index.html' || page === '';
}

function checkLogin() {
    if (isProtectedPage() && !localStorage.getItem('loggedIn')) {
        window.location.href = 'login.html';
    }
}

function parseResponse(response) {
    return response.json().then(data => ({ ok: response.ok, data }));
}

function isLocalTesting() {
    return ['file:', 'http:'].includes(window.location.protocol)
        && ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
}

function getLocalUsers() {
    try {
        const users = JSON.parse(localStorage.getItem('localUsers')) || [];
        return Array.isArray(users) ? users : [];
    } catch (error) {
        localStorage.removeItem('localUsers');
        return [];
    }
}

function saveLocalUsers(users) {
    localStorage.setItem('localUsers', JSON.stringify(users));
}

function finishAuth(username) {
    localStorage.setItem('loggedIn', 'true');
    localStorage.setItem('currentUser', username);
    window.location.href = 'index.html';
}

function completeLocalSignup(username, password, email) {
    const users = getLocalUsers();
    const usernameExists = users.some(user => user.username.toLowerCase() === username.toLowerCase());
    const emailExists = users.some(user => user.email.toLowerCase() === email.toLowerCase());

    if (usernameExists) {
        alert('Username already exists');
        return;
    }
    if (emailExists) {
        alert('Email already registered');
        return;
    }

    users.push({ username, password, email });
    saveLocalUsers(users);
    finishAuth(username);
}

function completeLocalLogin(username, password) {
    const users = getLocalUsers();
    const user = users.find(
        localUser => localUser.username.toLowerCase() === username.toLowerCase() && localUser.password === password
    );

    if (!user) {
        alert('Invalid username or password');
        return;
    }

    finishAuth(user.username);
}

function escapeHtml(value) {
    const div = document.createElement('div');
    div.textContent = value;
    return div.innerHTML;
}

function updateAuthUI() {
    const authContainer = document.getElementById('auth-container');
    if (!authContainer) return;

    const currentUser = localStorage.getItem('currentUser');
    if (!currentUser) {
        authContainer.innerHTML = '<a href="login.html">Login</a>';
        return;
    }

    authContainer.innerHTML = `Welcome, <strong>${escapeHtml(currentUser)}</strong> | <a href="#" id="logout-link">Logout</a>`;
    const logoutLink = document.getElementById('logout-link');
    if (!logoutLink) return;

    logoutLink.addEventListener('click', function(e) {
        e.preventDefault();
        localStorage.removeItem('currentUser');
        localStorage.removeItem('loggedIn');
        localStorage.removeItem('cart');
        cart = [];
        total = 0;
        updateCartIcon();
        updateCart();
        updateAuthUI();
        window.location.href = 'login.html';
    });
}

function normalizeHeaderLabels() {
    const searchButton = document.querySelector('.search-bar button');
    if (searchButton) {
        searchButton.textContent = 'Search';
        searchButton.type = 'button';
        searchButton.setAttribute('aria-label', 'Search products');
    }

    const cartLink = document.querySelector('#cart-icon a');
    const cartCount = document.getElementById('cart-count');
    if (cartLink && cartCount) {
        cartLink.textContent = 'Cart ';
        cartLink.appendChild(cartCount);
    }
}

function addEventListeners() {
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', handleLogin);
    }

    const signupForm = document.getElementById('signup-form-element');
    if (signupForm) {
        signupForm.addEventListener('submit', handleSignup);
    }

    const contactForm = document.getElementById('contact-form');
    if (contactForm) {
        contactForm.addEventListener('submit', handleContact);
    }

    const checkoutForm = document.getElementById('checkout-form');
    if (checkoutForm) {
        checkoutForm.addEventListener('submit', handleCheckoutSubmit);
    }
}

function handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    if (isLikelyStaticHosting() && !hasConfiguredBackend()) {
        alert('Backend is not connected. Deploy the Flask backend, then set config.js apiBaseUrl to that backend URL.');
        return;
    }

    fetch(apiUrl('/api/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
    })
        .then(parseResponse)
        .then(({ ok, data }) => {
            if (ok && data.success) {
                finishAuth(data.user.username);
                return;
            }
            alert(data.error || 'Invalid credentials');
        })
        .catch(error => {
            console.error('Login error:', error);
            if (isLocalTesting()) {
                completeLocalLogin(username, password);
                return;
            }
            alert('Login service is unavailable. Check that the Flask backend is deployed and config.js apiBaseUrl points to it. Current API: ' + apiBaseDescription());
        });
}

function handleSignup(e) {
    e.preventDefault();
    const username = document.getElementById('new-username').value.trim();
    const password = document.getElementById('new-password').value;
    const email = document.getElementById('email').value.trim();

    if (isLikelyStaticHosting() && !hasConfiguredBackend()) {
        alert('Backend is not connected. Deploy the Flask backend, then set config.js apiBaseUrl to that backend URL.');
        return;
    }

    fetch(apiUrl('/api/signup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, email }),
    })
        .then(parseResponse)
        .then(({ ok, data }) => {
            if (ok && data.success) {
                finishAuth(data.user.username);
                return;
            }
            alert(data.error || 'Signup failed');
        })
        .catch(error => {
            console.error('Signup error:', error);
            if (isLocalTesting()) {
                completeLocalSignup(username, password, email);
                return;
            }
            alert('Signup service is unavailable. Check that the Flask backend is deployed and config.js apiBaseUrl points to it. Current API: ' + apiBaseDescription());
        });
}

function handleContact(e) {
    e.preventDefault();
    const name = document.getElementById('contact-name').value.trim();
    const email = document.getElementById('contact-email').value.trim();
    const message = document.getElementById('contact-message').value.trim();

    fetch(apiUrl('/api/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message }),
    })
        .then(parseResponse)
        .then(({ ok, data }) => {
            if (ok && data.success) {
                alert(data.message || ('Thank you for your message, ' + name + '!'));
                e.target.reset();
                return;
            }
            alert(data.error || 'Could not send message.');
        })
        .catch(error => {
            console.error('Contact error:', error);
            alert('Could not send message. Please try again later.');
        });
}

function handleCheckoutSubmit(e) {
    e.preventDefault();
    if (cart.length === 0) {
        alert('Your cart is empty!');
        return;
    }

    const customerName = document.getElementById('cust-name').value.trim();
    const email = document.getElementById('cust-email').value.trim();
    const phone = document.getElementById('cust-phone').value.trim();
    const address = document.getElementById('address').value.trim();
    const city = document.getElementById('city').value.trim();
    const zip = document.getElementById('zip').value.trim();

    if (!customerName || !email || !phone || !address || !city || !zip) {
        alert('Please complete all checkout fields before placing your order.');
        return;
    }

    const payload = {
        username: localStorage.getItem('currentUser') || '',
        customerName,
        email,
        phone,
        address,
        city,
        zip,
        cartItems: cart.map(item => ({
            name: item.name,
            price: Number(item.price || 0),
            quantity: item.quantity || 1,
        })),
    };

    fetch(apiUrl('/api/order'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    })
        .then(parseResponse)
        .then(({ ok, data }) => {
            if (ok && data.success) {
                alert('Order submitted! Order ID: ' + data.orderId);
                cart = [];
                total = 0;
                localStorage.setItem('cart', JSON.stringify(cart));
                updateCart();
                updateCartIcon();
                window.location.href = 'index.html';
                return;
            }
            alert(data.error || 'Could not submit your order.');
        })
        .catch(error => {
            console.error('Checkout error:', error);
            alert('Could not submit your order. Please try again later.\nMake sure the Flask backend is running and reachable at: ' + apiBaseDescription());
        });
}

function setupGoogleSignIn() {
    const buttonTargets = [
        document.getElementById('google-login-button'),
        document.getElementById('google-signup-button')
    ].filter(Boolean);

    if (!buttonTargets.length) return;

    fetch(apiUrl('/api/google-config'))
        .then(parseResponse)
        .then(({ ok, data }) => {
            if (!ok || !data.clientId) {
                console.warn(data.error || 'Google sign-in is not configured');
                return;
            }
            waitForGoogleIdentity(() => renderGoogleButtons(data.clientId, buttonTargets));
        })
        .catch(error => {
            console.error('Google sign-in setup error:', error);
        });
}

function waitForGoogleIdentity(callback, attempts = 20) {
    if (window.google && google.accounts && google.accounts.id) {
        callback();
        return;
    }

    if (attempts <= 0) {
        console.warn('Google sign-in script did not load');
        return;
    }

    setTimeout(() => waitForGoogleIdentity(callback, attempts - 1), 250);
}

function renderGoogleButtons(clientId, buttonTargets) {
    google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredential
    });

    buttonTargets.forEach(target => {
        google.accounts.id.renderButton(target, {
            theme: 'outline',
            size: 'large',
            width: target.offsetWidth || 320,
            text: 'continue_with'
        });
    });
}

function handleGoogleCredential(response) {
    if (!response || !response.credential) {
        alert('Google sign-in did not return a credential.');
        return;
    }

    fetch(apiUrl('/api/google-login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: response.credential }),
    })
        .then(parseResponse)
        .then(({ ok, data }) => {
            if (ok && data.success) {
                finishAuth(data.user.username);
                return;
            }
            alert(data.error || 'Google sign-in failed');
        })
        .catch(error => {
            console.error('Google sign-in error:', error);
            alert('Google sign-in failed. Please try again later.');
        });
}

function getStoredCart() {
    try {
        const storedCart = JSON.parse(localStorage.getItem('cart')) || [];
        return Array.isArray(storedCart) ? storedCart : [];
    } catch (error) {
        localStorage.removeItem('cart');
        return [];
    }
}

function calculateCartTotal() {
    return cart.reduce((sum, item) => sum + Number(item.price || 0), 0);
}

function formatCurrency(amount) {
    return 'PKR ' + Number(amount || 0).toLocaleString('en-PK');
}

const productCatalog = [
    {
        category: 'phones',
        name: 'iPhone 16 Pro Max',
        description: 'Flagship iPhone with pro camera system and large display.',
        price: 569999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'phones',
        name: 'iPhone 16 Pro',
        description: 'Compact pro model with premium performance and camera features.',
        price: 499999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'phones',
        name: 'iPhone 16 Plus',
        description: 'Large-screen iPhone with strong battery life.',
        price: 399999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'phones',
        name: 'iPhone 16',
        description: 'Latest everyday iPhone with fast chip and bright display.',
        price: 349999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'phones',
        name: 'iPhone 15 Pro Max',
        description: 'Titanium pro iPhone with excellent camera and performance.',
        price: 459999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'phones',
        name: 'iPhone 15',
        description: 'Reliable iPhone with Dynamic Island and all-day battery.',
        price: 289999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'phones',
        name: 'iPhone SE',
        description: 'Affordable iPhone option with classic design.',
        price: 139999,
        image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'ASUS ROG Strix G16',
        description: 'High-refresh gaming laptop built for competitive play.',
        price: 459999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'Lenovo Legion 5',
        description: 'Balanced gaming laptop with strong cooling and performance.',
        price: 389999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'MSI Katana 15',
        description: 'Fast gaming notebook for esports and everyday work.',
        price: 329999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'HP Omen 16',
        description: 'Premium gaming machine with immersive display.',
        price: 429999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'Acer Predator Helios Neo 16',
        description: 'Powerful GPU laptop for gaming and creative workloads.',
        price: 449999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'Dell G15 Gaming',
        description: 'Durable gaming laptop with dependable performance.',
        price: 319999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'laptops',
        name: 'ASUS TUF Gaming A15',
        description: 'Tough gaming laptop with strong value and battery life.',
        price: 299999,
        image: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'JBL Flip 6',
        description: 'Portable waterproof speaker with punchy bass.',
        price: 34999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'JBL Charge 5',
        description: 'Loud Bluetooth speaker with power bank support.',
        price: 54999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'Sony SRS-XB100',
        description: 'Compact wireless speaker with extra bass tuning.',
        price: 17999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'Bose SoundLink Flex',
        description: 'Premium portable speaker with clear, balanced sound.',
        price: 69999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'Anker Soundcore Motion+',
        description: 'Hi-res Bluetooth speaker with wide stereo sound.',
        price: 28999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'Marshall Emberton II',
        description: 'Stylish portable speaker with rich Marshall sound.',
        price: 64999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'speakers',
        name: 'Xiaomi Portable Bluetooth Speaker',
        description: 'Affordable wireless speaker for travel and home listening.',
        price: 9999,
        image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'Sony WH-1000XM5',
        description: 'Premium noise-canceling wireless headphones.',
        price: 109999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'Bose QuietComfort Ultra',
        description: 'Comfortable wireless headphones with excellent ANC.',
        price: 119999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'Apple AirPods Max',
        description: 'Over-ear Apple headphones with spatial audio.',
        price: 154999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'JBL Tune 770NC',
        description: 'Wireless headphones with active noise cancellation.',
        price: 27999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'Soundcore Space Q45',
        description: 'Long battery life headphones with adaptive ANC.',
        price: 34999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'Beats Studio Pro',
        description: 'Stylish wireless headphones with powerful sound.',
        price: 89999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
    {
        category: 'headphones',
        name: 'Sennheiser Momentum 4',
        description: 'Audiophile wireless headphones with long battery life.',
        price: 99999,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    },
];

function renderProducts() {
    const productList = document.getElementById('product-list');
    if (!productList) return;

    productList.innerHTML = '';
    productCatalog.forEach(product => {
        const card = document.createElement('div');
        card.className = 'product';
        card.setAttribute('data-category', product.category);

        const image = document.createElement('img');
        image.src = product.image;
        image.alt = product.name;

        const title = document.createElement('h3');
        title.textContent = product.name;

        const description = document.createElement('p');
        description.textContent = product.description;

        const price = document.createElement('p');
        price.className = 'price';
        price.textContent = formatCurrency(product.price);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Add to Cart';
        button.addEventListener('click', () => addToCart(product.name, product.price));

        card.append(image, title, description, price, button);
        productList.appendChild(card);
    });
}

function searchProducts() {
    const searchInput = document.getElementById('search');
    if (!searchInput) return;

    const query = searchInput.value.toLowerCase();
    const products = document.querySelectorAll('.product');
    products.forEach(product => {
        const title = product.querySelector('h3').textContent.toLowerCase();
        product.style.display = title.includes(query) ? 'block' : 'none';
    });
}

function filterProductsByCategory(category) {
    const products = document.querySelectorAll('.product');
    products.forEach(product => {
        const matchesCategory = category === 'all' || product.getAttribute('data-category') === category;
        product.style.display = matchesCategory ? 'block' : 'none';
    });
}

function setupCategoryFilter() {
    const categorySelect = document.getElementById('category');
    if (!categorySelect) return;

    categorySelect.addEventListener('change', function() {
        filterProductsByCategory(this.value);
    });
    filterProductsByCategory(categorySelect.value);
}

function addToCart(name, price) {
    const numericPrice = Number(price);
    cart.push({ name, price: numericPrice });
    total = calculateCartTotal();
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartIcon();
    alert(name + ' added to cart!');
}

function updateCartIcon() {
    const cartCount = document.getElementById('cart-count');
    if (cartCount) {
        cartCount.textContent = cart.length;
    }
}

function updateCart() {
    const cartItems = document.getElementById('cart-items');
    if (!cartItems) return;

    cartItems.innerHTML = '';
    if (cart.length === 0) {
        const emptyMessage = document.createElement('div');
        emptyMessage.textContent = 'Your cart is empty.';
        cartItems.appendChild(emptyMessage);
    } else {
        cart.forEach(item => {
            const div = document.createElement('div');
            div.textContent = item.name + ' - ' + formatCurrency(item.price);
            cartItems.appendChild(div);
        });
    }

    const totalElement = document.getElementById('total');
    if (totalElement) {
        totalElement.textContent = formatCurrency(calculateCartTotal());
    }
}

function checkout() {
    if (cart.length === 0) {
        alert('Your cart is empty!');
        return;
    }

    alert('Order placed successfully! Total: ' + formatCurrency(calculateCartTotal()));
    cart = [];
    total = 0;
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCart();
    updateCartIcon();
}

function showSignup() {
    const loginPanel = document.getElementById('login-panel');
    const signupPanel = document.getElementById('signup-panel');
    if (loginPanel) loginPanel.style.display = 'none';
    if (signupPanel) signupPanel.style.display = 'block';
}

function showLogin() {
    const signupPanel = document.getElementById('signup-panel');
    const loginPanel = document.getElementById('login-panel');
    if (signupPanel) signupPanel.style.display = 'none';
    if (loginPanel) loginPanel.style.display = 'block';
}

console.log('Electronics Store Website Loaded Successfully');
