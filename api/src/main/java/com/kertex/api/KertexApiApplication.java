package com.kertex.api;

import com.kertex.api.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
public class KertexApiApplication {
    public static void main(String[] args) {
        SpringApplication.run(KertexApiApplication.class, args);
    }
}
