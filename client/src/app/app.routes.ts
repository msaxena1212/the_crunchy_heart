import { Routes } from '@angular/router';
import { adminAuthGuard } from './admin/admin.guard';

export const routes: Routes = [
    {
        path: '',
        pathMatch: 'full',
        title: 'The Crunchy Heart | Premium Makhana, Dry Fruits & Spices',
        loadComponent: () =>
            import('./home.component')
                .then(m => m.HomeComponent)
    },

    {
        path: 'product/:slug',
        title: 'Product Details | The Crunchy Heart',
        loadComponent: () =>
            import('./product-detail/product-detail.component')
                .then(m => m.ProductDetailComponent)
    },

    {
        path: 'shop',
        title: 'All Products | The Crunchy Heart',
        loadComponent: () =>
            import('./category/category.component')
                .then(m => m.CategoryComponent),
        data: { slug: 'all' }
    },

    {
        path: 'category/:slug',
        title: 'Shop Category | The Crunchy Heart',
        loadComponent: () =>
            import('./category/category.component')
                .then(m => m.CategoryComponent)
    },

    {
        path: 'policy/:type',
        title: 'Store Policies | The Crunchy Heart',
        loadComponent: () =>
            import('./policy/policy.component')
                .then(m => m.PolicyComponent)
    },

    {
        path: 'bulk',
        title: 'Bulk & Wholesale Makhana, Dry Fruits & Spices | The Crunchy Heart',
        loadComponent: () =>
            import('./bulk/bulk.component')
                .then(m => m.BulkComponent)
    },

    {
        path: 'faq',
        title: 'FAQs | The Crunchy Heart',
        loadComponent: () =>
            import('./pages/faq-page.component')
                .then(m => m.FaqPageComponent)
    },

    {
        path: 'our-story',
        title: 'Our Story | The Crunchy Heart',
        loadComponent: () =>
            import('./pages/our-story-page.component')
                .then(m => m.OurStoryPageComponent)
    },

    {
        path: 'gifting',
        title: 'Gifting & Hampers | The Crunchy Heart',
        loadComponent: () =>
            import('./pages/gifting-page.component')
                .then(m => m.GiftingPageComponent)
    },

    {
        path: 'quality',
        title: 'Quality & Certifications | The Crunchy Heart',
        loadComponent: () =>
            import('./pages/quality-page.component')
                .then(m => m.QualityPageComponent)
    },

    {
        path: 'cart',
        title: 'Your Cart | The Crunchy Heart',
        loadComponent: () =>
            import('./cart/cart.component')
                .then(m => m.CartComponent)
    },

    {
        path: 'checkout',
        title: 'Checkout | The Crunchy Heart',
        loadComponent: () =>
            import('./checkout/checkout.component')
                .then(m => m.CheckoutComponent)
    },

    {
        path: 'account',
        title: 'My Account | The Crunchy Heart',
        loadComponent: () =>
            import('./account/account.component')
                .then(m => m.AccountComponent)
    },

    {
        path: 'recover-order',
        title: 'Recover Your Order | The Crunchy Heart',
        loadComponent: () =>
            import('./recover-order/recover-order.component')
                .then(m => m.RecoverOrderComponent)
    },

    {
        path: 'orders/:orderNumber',
        title: 'Order Confirmation | The Crunchy Heart',
        loadComponent: () =>
            import('./order-confirmation/order-confirmation.component')
                .then(m => m.OrderConfirmationComponent)
    },

    {
        path: 'order-confirmation',
        title: 'Order Confirmation | The Crunchy Heart',
        loadComponent: () =>
            import('./order-confirmation/order-confirmation.component')
                .then(m => m.OrderConfirmationComponent)
    },

    {
        path: 'payment/callback',
        title: 'Payment Verification | The Crunchy Heart',
        loadComponent: () =>
            import('./order-confirmation/order-confirmation.component')
                .then(m => m.OrderConfirmationComponent)
    },

    // Owner console. Login is public; every other admin page sits under the shell, which applies the guard.
    {
        path: 'admin/login',
        loadComponent: () =>
            import('./admin/login/admin-login.component')
                .then(m => m.AdminLoginComponent)
    },
    {
        path: 'admin',
        canActivate: [adminAuthGuard],
        loadComponent: () =>
            import('./admin/shell/admin-shell.component')
                .then(m => m.AdminShellComponent),
        children: [
            { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
            {
                path: 'dashboard',
                loadComponent: () => import('./admin/dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent)
            },
            {
                path: 'orders',
                loadComponent: () => import('./admin/orders/admin-orders.component').then(m => m.AdminOrdersComponent)
            },
            {
                path: 'orders/:orderNumber',
                loadComponent: () => import('./admin/order-detail/admin-order-detail.component').then(m => m.AdminOrderDetailComponent)
            },
            {
                path: 'payments',
                loadComponent: () => import('./admin/payments/admin-payments.component').then(m => m.AdminPaymentsComponent)
            },
            {
                path: 'refunds',
                loadComponent: () => import('./admin/refunds/admin-refunds.component').then(m => m.AdminRefundsComponent)
            },
            {
                path: 'products',
                loadComponent: () => import('./admin/products/admin-products.component').then(m => m.AdminProductsComponent)
            },
            {
                path: 'products/:productId',
                loadComponent: () => import('./admin/products/admin-product-edit.component').then(m => m.AdminProductEditComponent)
            },
            {
                path: 'inventory',
                loadComponent: () => import('./admin/inventory/admin-inventory.component').then(m => m.AdminInventoryComponent)
            },
            {
                path: 'coupons',
                loadComponent: () => import('./admin/coupons/admin-coupons.component').then(m => m.AdminCouponsComponent)
            },
            {
                path: 'customers',
                loadComponent: () => import('./admin/customers/admin-customers.component').then(m => m.AdminCustomersComponent)
            },
            {
                path: 'reviews',
                loadComponent: () => import('./admin/reviews/admin-reviews.component').then(m => m.AdminReviewsComponent)
            },
            {
                path: 'analytics',
                loadComponent: () => import('./admin/analytics/admin-analytics.component').then(m => m.AdminAnalyticsComponent)
            },
            {
                path: 'settings',
                loadComponent: () => import('./admin/settings/admin-settings.component').then(m => m.AdminSettingsComponent)
            },
            {
                path: 'social',
                loadComponent: () => import('./admin/social/admin-social.component').then(m => m.AdminSocialComponent)
            },
        ]
    },

    {
        path: '**',
        title: 'Page Not Found | The Crunchy Heart',
        loadComponent: () =>
            import('./not-found/not-found.component')
                .then(m => m.NotFoundComponent)
    }
];