<?php
/**
 * Plugin Name: Lightning Commerce
 * Description: Connects Bolt Space to WooCommerce products, staff admin and checkout.
 * Version: 1.0.0
 * Requires Plugins: woocommerce
 */
defined( 'ABSPATH' ) || exit;

function lightning_settings() {
    return wp_parse_args( get_option( 'lightning_commerce', array() ), array(
        'tee' => 0, 'tank' => 0, 'delivery' => 0, 'privacy' => 0, 'terms' => 0, 'contact' => 0, 'checkout' => 0,
    ) );
}

add_action( 'admin_init', function () {
    register_setting( 'lightning_commerce', 'lightning_commerce', array(
        'type' => 'array',
        'sanitize_callback' => function ( $input ) {
            $settings = array();
            foreach ( array_keys( lightning_settings() ) as $key ) {
                $settings[ $key ] = absint( $input[ $key ] ?? 0 );
            }
            return $settings;
        },
    ) );
} );

add_action( 'admin_menu', function () {
    add_menu_page( 'Lightning', 'Lightning', 'manage_woocommerce', 'lightning', 'lightning_dashboard', 'dashicons-store', 55 );
} );

function lightning_dashboard() {
    if ( ! current_user_can( 'manage_woocommerce' ) ) {
        wp_die( 'You do not have access to the Lightning dashboard.', '', array( 'response' => 403 ) );
    }
    $links = array(
        'Products, photos, sizes and stock' => admin_url( 'edit.php?post_type=product' ),
        'Orders, fulfilment and refunds' => class_exists( 'Automattic\WooCommerce\Utilities\OrderUtil' ) &&
            Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled()
            ? admin_url( 'admin.php?page=wc-orders' ) : admin_url( 'edit.php?post_type=shop_order' ),
        'Discount codes' => admin_url( 'edit.php?post_type=shop_coupon' ),
        'Sales analytics' => admin_url( 'admin.php?page=wc-admin&path=/analytics/overview' ),
        'Store settings' => admin_url( 'admin.php?page=wc-settings' ),
        'Open Bolt Space' => add_query_arg( 'lightning_store', '1', home_url( '/' ) ),
    );
    echo '<div class="wrap"><h1>Lightning</h1><p>Manage the collection and orders in WooCommerce.</p><ul>';
    foreach ( $links as $title => $url ) {
        printf( '<li><a href="%s">%s</a></li>', esc_url( $url ), esc_html( $title ) );
    }
    echo '</ul>';
    $settings = lightning_settings();
    $policy_links = array();
    foreach ( array( 'delivery' => 'Delivery and returns', 'privacy' => 'Privacy', 'terms' => 'Terms', 'contact' => 'Contact' ) as $key => $label ) {
        $url = get_edit_post_link( $settings[ $key ] );
        if ( $url ) {
            $policy_links[ $label ] = $url;
        }
    }
    if ( $policy_links ) {
        echo '<h2>Store policies</h2><ul>';
        foreach ( $policy_links as $label => $url ) {
            printf( '<li><a href="%s">%s</a></li>', esc_url( $url ), esc_html( $label ) );
        }
        echo '</ul>';
    }
    if ( current_user_can( 'manage_options' ) ) {
        echo '<h2>Storefront connection</h2><p>Enter the two WooCommerce variable product IDs and four published policy page IDs. Enable checkout after testing the gateway and receiving approval for the sale terms.</p>';
        echo '<form action="options.php" method="post">';
        settings_fields( 'lightning_commerce' );
        foreach ( array( 'tee' => 'Tee product', 'tank' => 'Tank product', 'delivery' => 'Delivery and returns page', 'privacy' => 'Privacy page', 'terms' => 'Terms page', 'contact' => 'Contact page' ) as $key => $label ) {
            printf( '<p><label>%s <input type="number" min="0" name="lightning_commerce[%s]" value="%d"></label></p>', esc_html( $label ), esc_attr( $key ), $settings[ $key ] );
        }
        printf( '<p><label><input type="checkbox" name="lightning_commerce[checkout]" value="1" %s> Enable native WooCommerce checkout</label></p>', checked( $settings['checkout'], 1, false ) );
        submit_button();
        echo '</form>';
    }
    echo '</div>';
}

function lightning_catalog() {
    $settings = lightning_settings();
    $result = array();
    foreach ( array( 'tee', 'tank' ) as $slug ) {
        $product = wc_get_product( $settings[ $slug ] );
        if ( ! $product || ! $product->is_type( 'variable' ) || 'publish' !== $product->get_status() ) {
            continue;
        }
        $variants = array();
        foreach ( $product->get_children() as $id ) {
            $variant = wc_get_product( $id );
            if ( ! $variant || 'publish' !== $variant->get_status() ) {
                continue;
            }
            $attributes = $variant->get_variation_attributes();
            $size = strtoupper( $attributes['attribute_pa_size'] ?? $attributes['attribute_size'] ?? '' );
            if ( count( $attributes ) !== 1 || ! preg_match( '/^[A-Z0-9][A-Z0-9 -]{0,14}$/D', $size ) ) {
                continue;
            }
            // Duplicate sizes are ambiguous and must be resolved in WooCommerce.
            if ( array_key_exists( $size, $variants ) ) {
                $variants[ $size ] = null;
                continue;
            }
            $variants[ $size ] = array(
                'id' => $id,
                'price' => '' === $variant->get_price() ? null : (float) wc_get_price_to_display( $variant ),
                'available' => $variant->is_purchasable() && $variant->is_in_stock(),
            );
        }
        $photos = array();
        foreach ( array_unique( array_filter( array_merge( array( $product->get_image_id() ), $product->get_gallery_image_ids() ) ) ) as $attachment ) {
            $url = wp_get_attachment_image_url( $attachment, 'large' );
            if ( $url ) {
                $photos[] = array( 'src' => $url, 'alt' => get_post_meta( $attachment, '_wp_attachment_image_alt', true ) ?: $product->get_name() );
            }
        }
        $result[ $slug ] = array(
            'name' => $product->get_name(),
            'description' => wp_strip_all_tags( $product->get_short_description() ),
            'photos' => $photos, 'variants' => array_filter( $variants ),
        );
    }
    return $result;
}

function lightning_ready( $catalog ) {
    $settings = lightning_settings();
    if ( ! $settings['checkout'] || count( $catalog ) !== 2 || $settings['tee'] === $settings['tank'] || ! get_option( 'woocommerce_checkout_page_id' ) ) {
        return false;
    }
    foreach ( array( 'delivery', 'privacy', 'terms', 'contact' ) as $key ) {
        if ( 'publish' !== get_post_status( $settings[ $key ] ) || 'page' !== get_post_type( $settings[ $key ] ) ) {
            return false;
        }
    }
    foreach ( $catalog as $item ) {
        if ( ! $item['variants'] ) {
            return false;
        }
    }
    return true;
}

add_action( 'template_redirect', function () {
    if ( '1' !== ( $_GET['lightning_store'] ?? '' ) ) {
        return;
    }
    if ( ! function_exists( 'WC' ) ) {
        wp_die( 'WooCommerce is unavailable.', '', array( 'response' => 503 ) );
    }
    $file = __DIR__ . '/storefront/index.html';
    if ( ! is_readable( $file ) ) {
        wp_die( 'The Lightning storefront bundle is missing.', '', array( 'response' => 503 ) );
    }

    nocache_headers();
    $catalog = lightning_catalog();
    $settings = lightning_settings();
    $assets = plugin_dir_url( __FILE__ ) . 'storefront/';
    $html = file_get_contents( $file );
    $html = preg_replace_callback( '/\b(href|src)="(assets\/[^"]+|bolt\.css[^"]*|collection\.js[^"]*|bolt-shop\.js[^"]*)"/', function ( $match ) use ( $assets ) {
        return $match[1] . '="' . esc_url( $assets . $match[2] ) . '"';
    }, $html );
    foreach ( array( 'delivery-returns' => 'delivery', 'privacy' => 'privacy', 'terms' => 'terms', 'contact' => 'contact' ) as $file_name => $key ) {
        $published = 'publish' === get_post_status( $settings[ $key ] ) && 'page' === get_post_type( $settings[ $key ] );
        $url = $published ? get_permalink( $settings[ $key ] ) : $assets . 'info/' . $file_name . '.html';
        $html = str_replace( 'href="info/' . $file_name . '.html"', 'href="' . esc_url( $url ) . '"', $html );
    }
    $config = wp_json_encode( array(
        'catalog' => $catalog,
        'assetBase' => $assets,
        'currency' => get_woocommerce_currency(),
        'checkout' => lightning_ready( $catalog ) ? admin_url( 'admin-ajax.php' ) : '',
        'nonce' => wp_create_nonce( 'lightning_checkout' ),
    ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
    status_header( 200 );
    header( 'Content-Type: text/html; charset=UTF-8' );
    echo str_replace( '</head>', '<script>window.lightningCommerce=' . $config . ';</script></head>', $html );
    exit;
}, 0 );

function lightning_checkout() {
    if ( 'POST' !== ( $_SERVER['REQUEST_METHOD'] ?? '' ) ||
        ! check_ajax_referer( 'lightning_checkout', 'nonce', false ) ) {
        wp_send_json_error( 'Refresh Bolt Space and try again.', 403 );
    }
    $origin = wp_parse_url( $_SERVER['HTTP_ORIGIN'] ?? '' );
    $site = wp_parse_url( home_url() );
    foreach ( array( 'scheme', 'host', 'port' ) as $part ) {
        if ( ( $origin[ $part ] ?? '' ) !== ( $site[ $part ] ?? '' ) ) {
            wp_send_json_error( 'Open Bolt Space from the store domain.', 403 );
        }
    }
    if ( ! function_exists( 'WC' ) ) {
        wp_send_json_error( 'Checkout is unavailable.', 503 );
    }
    $catalog = lightning_catalog();
    if ( ! lightning_ready( $catalog ) ) {
        wp_send_json_error( 'Checkout is unavailable.', 503 );
    }
    $raw = $_POST['items'] ?? '';
    $rows = is_string( $raw ) && strlen( $raw ) < 10000 ? json_decode( wp_unslash( $raw ), true ) : null;
    if ( ! is_array( $rows ) || ! $rows || count( $rows ) > 50 ) {
        wp_send_json_error( 'Your cart selection is invalid.', 400 );
    }
    $selection = array();
    foreach ( $rows as $row ) {
        if ( ! is_array( $row ) || ! is_int( $row['id'] ?? null ) || ! is_int( $row['qty'] ?? null ) ||
            $row['qty'] < 1 || $row['qty'] > 99 || isset( $selection[ $row['id'] ] ) ) {
            wp_send_json_error( 'Check the quantities in your cart.', 400 );
        }
        $selection[ $row['id'] ] = $row['qty'];
    }
    $allowed = array();
    foreach ( $catalog as $item ) {
        foreach ( $item['variants'] as $variant ) {
            if ( $variant['available'] ) {
                $allowed[ $variant['id'] ] = true;
            }
        }
    }
    if ( array_diff_key( $selection, $allowed ) ) {
        wp_send_json_error( 'A selected size is no longer available. Refresh the collection and try again.', 409 );
    }

    wc_load_cart();
    WC()->session->set_customer_session_cookie( true );
    $cart = WC()->cart;
    $previous = $cart->get_cart_contents();
    $cart->set_cart_contents( array() );
    try {
        foreach ( $selection as $id => $quantity ) {
            $variation = wc_get_product( $id );
            if ( ! $variation || ! $cart->add_to_cart( $variation->get_parent_id(), $quantity, $id, $variation->get_variation_attributes() ) ) {
                throw new RuntimeException( 'Cart rejected.' );
            }
        }
        $cart->calculate_totals();
    } catch ( Throwable $error ) {
        $cart->set_cart_contents( $previous );
        $cart->calculate_totals();
        wc_clear_notices();
        wp_send_json_error( 'Stock or availability changed. Refresh the collection and check your quantities.', 409 );
    }
    wp_send_json_success( array( 'checkout' => wc_get_checkout_url() ) );
}
add_action( 'wp_ajax_lightning_checkout', 'lightning_checkout' );
add_action( 'wp_ajax_nopriv_lightning_checkout', 'lightning_checkout' );
